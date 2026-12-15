import { describe, expect, it } from "vitest";

import { addBusinessDays, businessDayOf, startOfBusinessDay, timeOfBusinessDay } from "@/lib/business-day";
import type { SaleLine } from "@/lib/store-system/contract";
import { ctx, simulator } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import type { ActingUser } from "./context";
import { NotFoundError } from "./errors";
import { listRegionsWithStores } from "./locations";
import { pullSales } from "./pulls";
import {
  salesByCategory,
  salesByHour,
  salesByProduct,
  salesByRegion,
  salesByStore,
  salesSummary,
  type SalesFilter,
} from "./sales";
import { deactivateStore, listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026, 10:00 WIB. */
const NOW = new Date("2026-12-15T03:00:00Z");
const TODAY = businessDayOf(NOW);
const today: SalesFilter = { period: { choice: "hari-ini" }, now: NOW };
const lastWeek: SalesFilter = { period: { choice: "7-hari" }, now: NOW };

/** Demo locations with every Store pulled at NOW (90 days of history). */
async function givenPulledStores() {
  await givenDemoLocations(ctx);
  await pullSales(ctx, { allStores: true }, NOW);
  const locations = await listRegionsWithStores(ctx, (await givenUser(ctx, { role: "bi_analyst" })));
  const region = (name: string) => locations.find((r) => r.name === name)!;
  const store = (code: string) => locations.flatMap((r) => r.stores).find((s) => s.code === code)!;
  return { region, store };
}

/** The sale lines the Store System holds for a Store between two instants: the independent truth. */
function storeSystemLines(code: string, since: Date, until: Date): Promise<SaleLine[]> {
  return simulator.storeSystem(code, "simulator-demo-token").salesLines({ since: new Date(since.getTime() - 1), until: new Date(until.getTime() - 1), asOf: NOW });
}

const net = (lines: SaleLine[]) => lines.reduce((sum, l) => sum + l.netAmount, 0);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const ALL_CODES = ["JBR-01", "JBR-02", "JBR-03", "JKT-01", "JKT-02", "JKT-03", "JTM-01", "JTM-02", "JTM-03"];

describe("Every sales read is limited to the user's Location Scope", () => {
  const cases: { role: ActingUser["role"]; region?: string; store?: string; codes: string[]; regions: string[] }[] = [
    { role: "bi_lead", codes: ALL_CODES, regions: ["Jabodetabek", "Jawa Barat", "Jawa Timur"] },
    { role: "bi_analyst", codes: ALL_CODES, regions: ["Jabodetabek", "Jawa Barat", "Jawa Timur"] },
    { role: "regional_manager", region: "Jawa Barat", codes: ["JBR-01", "JBR-02", "JBR-03"], regions: ["Jawa Barat"] },
    { role: "store_manager", store: "JTM-01", codes: ["JTM-01"], regions: ["Jawa Timur"] },
  ];

  it.each(cases)("$role $region$store sees only its Stores in every read", async ({ role, region, store, codes, regions }) => {
    await givenPulledStores();
    const user = await givenUser(ctx, { role, region, store });
    const expectedNet = sum(
      await Promise.all(codes.map(async (code) => net(await storeSystemLines(code, startOfBusinessDay(TODAY), NOW)))),
    );

    const summary = await salesSummary(ctx, user, today);
    const stores = await salesByStore(ctx, user, today);
    const byRegion = await salesByRegion(ctx, user, today);
    const products = await salesByProduct(ctx, user, today);
    const categories = await salesByCategory(ctx, user, today);
    const hours = await salesByHour(ctx, user, today);

    expect(summary.storeCount).toBe(codes.length);
    expect(summary.figures.netSales).toBe(expectedNet);
    expect(stores.map((s) => s.code).sort()).toEqual(codes);
    expect(byRegion.map((r) => r.name).sort()).toEqual(regions);
    expect(sum(products.map((p) => p.netSales))).toBe(expectedNet);
    expect(sum(categories.map((c) => c.netSales))).toBe(expectedNet);
    expect(sum(hours.map((h) => h.netSales))).toBe(expectedNet);
  });

  it("refuses a Region or Store outside the scope as not found, in every read", async () => {
    const { region, store } = await givenPulledStores();
    const manager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
    const storeManager = await givenUser(ctx, { role: "store_manager", store: "JTM-01" });
    const reads = [salesSummary, salesByStore, salesByRegion, salesByProduct, salesByCategory, salesByHour];

    for (const read of reads) {
      await expect(read(ctx, manager, { ...today, regionId: region("Jabodetabek").id })).rejects.toThrow(NotFoundError);
      await expect(read(ctx, manager, { ...today, storeId: store("JKT-01").id })).rejects.toThrow(NotFoundError);
      await expect(read(ctx, storeManager, { ...today, storeId: store("JTM-02").id })).rejects.toThrow(NotFoundError);
      await expect(
        read(ctx, manager, { ...today, regionId: region("Jawa Barat").id, storeId: store("JTM-01").id }),
      ).rejects.toThrow(NotFoundError);
    }
    expect((await salesSummary(ctx, manager, { ...today, storeId: store("JBR-02").id })).storeCount).toBe(1);
  });
});

describe("Drill-down Region › Store › product", () => {
  it("adds up at every level and matches the sale lines", async () => {
    const { region } = await givenPulledStores();
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const total = (await salesSummary(ctx, analyst, lastWeek)).figures.netSales;
    const truth = sum(
      await Promise.all(
        ALL_CODES.map(async (code) =>
          net(await storeSystemLines(code, startOfBusinessDay(addBusinessDays(TODAY, -6)), NOW)),
        ),
      ),
    );

    const regions = await salesByRegion(ctx, analyst, lastWeek);
    expect(total).toBe(truth);
    expect(sum(regions.map((r) => r.netSales))).toBe(total);

    const westJava = region("Jawa Barat").id;
    const westJavaTotal = regions.find((r) => r.id === westJava)!.netSales;
    const stores = await salesByStore(ctx, analyst, { ...lastWeek, regionId: westJava });
    expect(stores.map((s) => s.regionName)).toEqual(["Jawa Barat", "Jawa Barat", "Jawa Barat"]);
    expect(sum(stores.map((s) => s.netSales))).toBe(westJavaTotal);
    expect(sum((await salesByProduct(ctx, analyst, { ...lastWeek, regionId: westJava })).map((p) => p.netSales))).toBe(
      westJavaTotal,
    );

    for (const store of stores) {
      const products = await salesByProduct(ctx, analyst, { ...lastWeek, storeId: store.id });
      expect(sum(products.map((p) => p.netSales))).toBe(store.netSales);
      expect(products[0]).toMatchObject({ category: expect.any(String), code: expect.stringMatching(/^SM\d{5}$/) });
    }
  });
});

describe("Sales figures", () => {
  it("count transactions with a sale line, not returns or voids", async () => {
    const { store } = await givenPulledStores();
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const period: SalesFilter = { period: { choice: "30-hari" }, now: NOW, storeId: store("JKT-02").id };
    const lines = await storeSystemLines("JKT-02", startOfBusinessDay(addBusinessDays(TODAY, -29)), NOW);
    const withSale = new Set(lines.filter((l) => l.type === "sale").map((l) => l.transactionNo));
    const returnOnly = new Set(lines.filter((l) => l.type === "return").map((l) => l.transactionNo));
    expect(returnOnly.size).toBeGreaterThan(0);
    expect(lines.some((l) => l.type === "void")).toBe(true);

    const { figures } = await salesSummary(ctx, analyst, period);

    expect(figures.transactions).toBe(withSale.size);
    expect(figures.netSales).toBe(net(lines));
    expect(figures.averagePerTransaction).toBeCloseTo(net(lines) / withSale.size, 6);
    const memberNet = net(lines.filter((l) => l.memberCardNo));
    expect(figures.memberShare).toBeCloseTo(memberNet / net(lines), 10);
  });

  it("compare today with the 4 most recent same weekdays up to the same time of day", async () => {
    const { store } = await givenPulledStores();
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const sinceMidnight = timeOfBusinessDay(NOW);
    const sameWeekdays = [1, 2, 3, 4].map((week) => addBusinessDays(TODAY, -7 * week));
    const baseline =
      sum(
        await Promise.all(
          sameWeekdays.map(async (day) => {
            const start = startOfBusinessDay(day);
            return net(await storeSystemLines("JKT-01", start, new Date(start.getTime() + sinceMidnight)));
          }),
        ),
      ) / 4;
    const todayNet = net(await storeSystemLines("JKT-01", startOfBusinessDay(TODAY), NOW));

    const summary = await salesSummary(ctx, analyst, { ...today, storeId: store("JKT-01").id });

    expect(summary.comparison?.label).toBe("rata-rata Selasa");
    expect(summary.comparison?.netSales).toBeCloseTo((todayNet - baseline) / baseline, 10);
    const [row] = await salesByStore(ctx, analyst, { ...today, storeId: store("JKT-01").id });
    expect(row.baselineNetSales).toBeCloseTo(baseline, 6);
  });

  it("show no weekday comparison with fewer than 4 same weekdays of data", async () => {
    const { store } = await givenPulledStores();
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    // History starts 16 Sep 2026: on Tuesday 6 Oct only 29 Sep and 22 Sep came before.
    const early: SalesFilter = { period: { choice: "hari-ini" }, now: new Date("2026-10-06T03:00:00Z") };

    const summary = await salesSummary(ctx, analyst, early);
    const hours = await salesByHour(ctx, analyst, early);
    const [first] = await salesByStore(ctx, analyst, { ...early, storeId: store("JKT-01").id });

    expect(summary.figures.netSales).toBeGreaterThan(0);
    expect(summary.comparison).toBeNull();
    expect(hours.every((h) => h.average === null)).toBe(true);
    expect(first.change).toBeNull();
  });

  it("give category shares that add up to the whole and a 7-day spark", async () => {
    await givenPulledStores();
    const lead = await givenUser(ctx, { role: "bi_lead" });

    const categories = await salesByCategory(ctx, lead, today);
    const summary = await salesSummary(ctx, lead, today);

    expect(sum(categories.map((c) => c.share))).toBeCloseTo(1, 10);
    expect(summary.daily.map((d) => d.businessDay)).toEqual(
      [6, 5, 4, 3, 2, 1, 0].map((n) => addBusinessDays(TODAY, -n)),
    );
    expect(summary.daily.at(-1)?.figures.netSales).toBe(summary.figures.netSales);
  });
});

describe("Stores on the sales dashboards", () => {
  it("show Not Connected Stores without data and leave Deactivated Stores out", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const all = await listStoresForAdmin(ctx, admin);
    const id = (code: string) => all.find((s) => s.code === code)!.id;
    await pullSales(ctx, { storeId: id("JKT-01") }, NOW);
    await deactivateStore(ctx, admin, id("JKT-03"));
    const lead = await givenUser(ctx, { role: "bi_lead" });

    const stores = await salesByStore(ctx, lead, today);
    const summary = await salesSummary(ctx, lead, today);

    expect(stores.map((s) => s.code)).not.toContain("JKT-03");
    expect(stores.find((s) => s.code === "JKT-02")).toMatchObject({ status: "not_connected", netSales: 0, change: null });
    expect(summary).toMatchObject({ storeCount: 8, connectedStoreCount: 1, regionCount: 3 });
  });
});
