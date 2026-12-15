import { describe, expect, it } from "vitest";

import { addBusinessDays, businessDayOf } from "@/lib/business-day";
import { storeProfile } from "@/lib/simulator/generator";
import { stockAt } from "@/lib/simulator/stock";
import { ctx, outbox, simulator } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";

import type { ActingUser } from "./context";
import { NotFoundError } from "./errors";
import { pullSales, pullStock } from "./pulls";
import {
  countOutOfStock,
  listExpiringSoon,
  listOutOfStock,
  stockLevels,
  stockOverview,
  stockoutsPerMonth,
} from "./stock";
import { deactivateStore, listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026, 10:00 WIB. */
const T0 = new Date("2026-12-15T03:00:00Z");
const later = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);

async function givenStores() {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  return { admin, id };
}

/** A product JKT-01 has on the shelf at T0 (so a stock Pull makes it a Carried Product). */
function productOnShelf(code = "JKT-01") {
  const onShelf = new Set(stockAt(code, T0, { scale: 0.05 }).map((b) => b.productCode));
  return storeProfile(code).carriedProductCodes.find((p) => onShelf.has(p))!;
}

const outOfStockCodes = async (user: ActingUser, at: Date) =>
  (await listOutOfStock(ctx, user, { now: at })).map((r) => `${r.storeCode} ${r.productCode}`);

describe("A stock Pull and Stockouts", () => {
  it("opens one Stockout when a Carried Product is forced out of stock, emailing each Regional Manager of the Region once", async () => {
    const { id } = await givenStores();
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Yohana" });
    const dian = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Dian" });
    const sri = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat", name: "Sri" });
    const biLead = await givenUser(ctx, { role: "bi_lead" });
    const product = productOnShelf();
    await pullStock(ctx, { storeId: id("JKT-01") }, T0);
    expect(outbox.messages).toHaveLength(0);

    simulator.scenarios.forceOutOfStock("JKT-01", product);
    const [result] = await pullStock(ctx, { storeId: id("JKT-01") }, later(1));

    expect(result).toMatchObject({ outcome: "success", stockoutsOpened: 1 });
    expect(await outOfStockCodes(ALL_STORES_READER, later(1))).toEqual([`JKT-01 ${product}`]);
    expect(outbox.to(yohana.email)).toHaveLength(1);
    expect(outbox.to(dian.email)).toHaveLength(1);
    expect(outbox.to(sri.email)).toHaveLength(0);
    expect(outbox.to(biLead.email)).toHaveLength(0);
    const [email] = outbox.to(yohana.email);
    expect(email.subject).toMatch(/^\[Stok habis\] .+ di Sentosa Mart Kemang$/);
    expect(email.text).toContain("Stok menyentuh nol pukul 11.00 WIB.");
    expect(email.text).toContain(`http://localhost:3000/stok?toko=${id("JKT-01")}`);

    // Still out of stock: no new Stockout, no new email.
    await pullStock(ctx, { storeId: id("JKT-01") }, later(2));
    expect(outbox.messages).toHaveLength(2);
    expect(await outOfStockCodes(ALL_STORES_READER, later(2))).toEqual([`JKT-01 ${product}`]);
    const [row] = await listOutOfStock(ctx, ALL_STORES_READER, { now: later(2) });
    expect(row).toMatchObject({ since: later(1), stockUpdatedAt: later(2), alert: { status: "sent", recipients: 2 } });
  });

  it("closes the Stockout on restock, and the next zero is a new Stockout with a new Alert", async () => {
    const { id } = await givenStores();
    const rm = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const product = productOnShelf();
    await pullStock(ctx, { storeId: id("JKT-01") }, T0);
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, later(1));

    simulator.scenarios.clearOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, later(2));
    expect(await outOfStockCodes(ALL_STORES_READER, later(2))).toEqual([]);

    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, later(3));
    expect(await outOfStockCodes(ALL_STORES_READER, later(3))).toEqual([`JKT-01 ${product}`]);
    expect(outbox.to(rm.email)).toHaveLength(2);
    const months = await stockoutsPerMonth(ctx, ALL_STORES_READER, { now: later(3) });
    expect(months.stores.find((s) => s.code === "JKT-01")?.total).toBe(2);
  });

  it("never counts a product the Store has never carried as Out of Stock", async () => {
    const { id } = await givenStores();
    await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const product = productOnShelf();
    simulator.scenarios.forceOutOfStock("JKT-01", product);

    await pullStock(ctx, { storeId: id("JKT-01") }, T0);
    await pullStock(ctx, { storeId: id("JKT-01") }, later(1));

    expect(await outOfStockCodes(ALL_STORES_READER, later(1))).toEqual([]);
    expect(outbox.messages).toHaveLength(0);
    const levels = await stockLevels(ctx, ALL_STORES_READER, id("JKT-01"));
    expect(levels.rows.some((r) => r.productCode === product)).toBe(false);
    expect(levels.rows.every((r) => !r.outOfStock && r.quantity > 0)).toBe(true);
  });

  it("records the Alert of a Region with no Regional Manager without emailing anyone", async () => {
    const { id } = await givenStores();
    const product = productOnShelf("JBR-01");
    await pullStock(ctx, { storeId: id("JBR-01") }, T0);
    simulator.scenarios.forceOutOfStock("JBR-01", product);

    await pullStock(ctx, { storeId: id("JBR-01") }, later(1));

    expect(outbox.attempts).toBe(0);
    const [row] = await listOutOfStock(ctx, ALL_STORES_READER, { now: later(1) });
    expect(row).toMatchObject({ storeCode: "JBR-01", productCode: product, alert: { status: "no_recipients" } });
  });

  it("records an email that could not be sent, and still emails the other Regional Managers", async () => {
    const { id } = await givenStores();
    await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "A" });
    const second = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "B" });
    const product = productOnShelf();
    await pullStock(ctx, { storeId: id("JKT-01") }, T0);
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    outbox.failNext(1);

    await pullStock(ctx, { storeId: id("JKT-01") }, later(1));

    expect(outbox.to(second.email)).toHaveLength(1);
    const [row] = await listOutOfStock(ctx, ALL_STORES_READER, { now: later(1) });
    expect(row.alert).toMatchObject({ status: "failed", recipients: 2, failed: 1 });
  });

  it("does not pull a Deactivated Store, so it raises no Alerts", async () => {
    const { admin, id } = await givenStores();
    const rm = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const product = productOnShelf();
    await pullStock(ctx, { allStores: true }, T0);
    await deactivateStore(ctx, admin, id("JKT-01"));
    simulator.scenarios.forceOutOfStock("JKT-01", product);

    const results = await pullStock(ctx, { allStores: true }, later(1));

    expect(results.map((r) => r.storeCode)).not.toContain("JKT-01");
    expect(outbox.to(rm.email)).toHaveLength(0);
  });

  it("skips a Pull at a Reference Time before the Store's last stock Pull", async () => {
    const { id } = await givenStores();
    await pullStock(ctx, { storeId: id("JKT-01") }, later(2));

    const [result] = await pullStock(ctx, { storeId: id("JKT-01") }, later(1));

    expect(result).toMatchObject({ outcome: "skipped" });
    expect((await stockLevels(ctx, ALL_STORES_READER, id("JKT-01"))).lastStockPullAt).toEqual(later(2));
  });
});

describe("Stock reads", () => {
  it("lists Batches expiring within 7 days of the current Business Day, as the Store System reported them", async () => {
    const { id } = await givenStores();
    await pullStock(ctx, { storeId: id("JKT-01") }, T0);

    const rows = await listExpiringSoon(ctx, ALL_STORES_READER, { now: T0 });

    const today = businessDayOf(T0);
    const expected = stockAt("JKT-01", T0, { scale: 0.05 })
      .filter((b) => b.expiryDate >= today && b.expiryDate <= addBusinessDays(today, 7))
      .map((b) => `${b.batchNo} ${b.quantity} ${b.expiryDate}`)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(rows.map((r) => `${r.batchNo} ${r.quantity} ${r.expiryDate}`).sort()).toEqual(expected);
    expect(rows.every((r) => r.daysLeft >= 0 && r.daysLeft <= 7)).toBe(true);
    // Two days later the list moves with the Business Day.
    const inTwoDays = await listExpiringSoon(ctx, ALL_STORES_READER, { now: later(48) });
    expect(inTwoDays.every((r) => r.expiryDate >= addBusinessDays(today, 2))).toBe(true);
  });

  it("counts Stockouts per Store and per Region in the month each starts", async () => {
    const { id } = await givenStores();
    const product = productOnShelf();
    const nov30 = new Date("2026-11-30T14:00:00Z"); // 30 Nov 21:00 WIB
    await pullStock(ctx, { storeId: id("JKT-01") }, new Date("2026-11-30T03:00:00Z"));
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, nov30);
    // Ends in December; still counted in November.
    simulator.scenarios.clearOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, new Date("2026-12-01T03:00:00Z"));
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, new Date("2026-12-02T03:00:00Z"));

    const months = await stockoutsPerMonth(ctx, ALL_STORES_READER, { now: T0 });

    expect(months.months).toEqual(["2026-11", "2026-12"]);
    expect(months.stores.find((s) => s.code === "JKT-01")?.counts).toEqual([1, 1]);
    expect(months.regions.find((r) => r.name === "Jabodetabek")?.counts).toEqual([1, 1]);
    expect(months.regions.find((r) => r.name === "Jawa Barat")?.counts).toEqual([0, 0]);
    const overview = await stockOverview(ctx, ALL_STORES_READER, { now: T0 });
    expect(overview.stockouts).toEqual({ month: "2026-12", count: 1, previousMonthCount: 1 });
  });

  it("shows each role only the stock of its Location Scope", async () => {
    const { id } = await givenStores();
    const jkt = productOnShelf("JKT-01");
    const jbr = productOnShelf("JBR-01");
    await pullStock(ctx, { allStores: true }, T0);
    simulator.scenarios.forceOutOfStock("JKT-01", jkt);
    simulator.scenarios.forceOutOfStock("JBR-01", jbr);
    await pullStock(ctx, { allStores: true }, later(1));
    const rm = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
    const sm = await givenUser(ctx, { role: "store_manager", store: "JKT-01" });
    const analyst = await givenUser(ctx, { role: "bi_analyst" });

    expect(await outOfStockCodes(analyst, later(1))).toEqual(expect.arrayContaining([`JKT-01 ${jkt}`, `JBR-01 ${jbr}`]));
    expect(await outOfStockCodes(rm, later(1))).toEqual([`JBR-01 ${jbr}`]);
    expect(await outOfStockCodes(sm, later(1))).toEqual([`JKT-01 ${jkt}`]);
    expect(await countOutOfStock(ctx, rm)).toBe(1);
    expect((await listExpiringSoon(ctx, rm, { now: later(1) })).every((r) => r.regionName === "Jawa Barat")).toBe(true);
    expect((await stockoutsPerMonth(ctx, sm, { now: later(1) })).stores.map((s) => s.code)).toEqual(["JKT-01"]);
    expect((await stockOverview(ctx, rm, { now: later(1) })).storeCount).toBe(3);

    await expect(stockLevels(ctx, rm, id("JKT-01"))).rejects.toThrow(NotFoundError);
    await expect(listOutOfStock(ctx, sm, { now: later(1), storeId: id("JBR-01") })).rejects.toThrow(NotFoundError);
    await expect(listExpiringSoon(ctx, sm, { now: later(1), regionId: 1 })).rejects.toThrow(NotFoundError);
    await expect(stockOverview(ctx, rm, { now: later(1), storeId: id("JKT-01") })).rejects.toThrow(NotFoundError);
  });

  it("gives the Store Manager the average units sold on the same weekday for each product out of stock", async () => {
    const { id } = await givenStores();
    const product = productOnShelf();
    await pullSales(ctx, { storeId: id("JKT-01") }, T0);
    await pullStock(ctx, { storeId: id("JKT-01") }, T0);
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, later(1));
    const sm = await givenUser(ctx, { role: "store_manager", store: "JKT-01" });

    const [row] = await listOutOfStock(ctx, sm, { now: later(1) });

    const weekdays = [7, 14, 21, 28].map((d) => addBusinessDays(businessDayOf(T0), -d));
    const lines = await Promise.all(
      weekdays.map((day) =>
        simulator.storeSystem("JKT-01", "simulator-demo-token").salesLines({
          since: new Date(Date.parse(`${day}T00:00:00+07:00`) - 1),
          until: new Date(Date.parse(`${day}T23:59:59.999+07:00`)),
          asOf: T0,
        }),
      ),
    );
    const sold = lines.flat().filter((l) => l.productCode === product).reduce((sum, l) => sum + l.quantity, 0);
    expect(row.weekdayAverage).toBe(Math.round(sold / 4));
  });
});
