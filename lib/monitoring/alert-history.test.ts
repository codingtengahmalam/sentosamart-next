import { describe, expect, it } from "vitest";

import { storeProfile } from "@/lib/simulator/generator";
import { stockAt } from "@/lib/simulator/stock";
import { ctx, outbox, simulator } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import { countAlertsNeedingAttention, listAlerts, salesDropsToday } from "./alert-history";
import { checkLateStores } from "./late";
import { pullEverything, pullSales, pullStock } from "./pulls";
import { listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026 at a WIB time. */
const at = (time: string) => new Date(`2026-12-15T${time}:00+07:00`);

function productOnShelf(code: string) {
  const onShelf = new Set(stockAt(code, at("08:00"), { scale: 0.05 }).map((b) => b.productCode));
  return storeProfile(code).carriedProductCodes.find((p) => onShelf.has(p))!;
}

describe("The Alert history", () => {
  it("lists the Alerts of the viewer's Location Scope, newest first, with recipients and status", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const all = await listStoresForAdmin(ctx, admin);
    const id = (code: string) => all.find((s) => s.code === code)!.id;
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Yohana" });
    const bambang = await givenUser(ctx, { role: "regional_manager", region: "Jawa Timur", name: "Bambang" });
    const kemang = await givenUser(ctx, { role: "store_manager", store: "JKT-01" });
    const dewi = await givenUser(ctx, { role: "bi_lead", name: "Dewi" });
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const product = productOnShelf("JKT-01");

    await pullEverything(ctx, { storeId: id("JKT-01") }, at("07:00"));
    await pullEverything(ctx, { storeId: id("JBR-01") }, at("07:00"));
    // A Stockout at Kemang, recovered later.
    simulator.scenarios.forceOutOfStock("JKT-01", product);
    await pullEverything(ctx, { storeId: id("JKT-01") }, at("08:00"));
    // Dago stops responding and becomes Late.
    simulator.scenarios.stopResponding("JBR-01");
    await checkLateStores(ctx, at("09:01"));
    simulator.scenarios.clearOutOfStock("JKT-01", product);
    await pullStock(ctx, { storeId: id("JKT-01") }, at("09:30"));
    // Kemang's sales stop for the rest of the day: a Sales Drop by the evening.
    simulator.scenarios.dropSales("JKT-01", "2026-12-15", 0);
    await pullEverything(ctx, { storeId: id("JKT-01") }, at("21:00"));

    const forDewi = await listAlerts(ctx, dewi);
    expect(forDewi.total).toBe(3);
    expect(forDewi.rows.map((a) => [a.kind, a.storeCode, a.status])).toEqual([
      ["sales_drop", "JKT-01", null],
      ["late_store", "JBR-01", "active"],
      ["stockout", "JKT-01", "recovered"],
    ]);
    const [drop, late, stockout] = forDewi.rows;
    expect(drop.recipients.map((r) => r.name)).toEqual(["Yohana"]);
    expect(drop.salesDrop!.change).toBeLessThanOrEqual(-0.2);
    expect(late.recipients.map((r) => [r.name, r.outcome])).toEqual([["Dewi", "sent"]]);
    expect(late.lateSince).toEqual(at("07:00"));
    expect(stockout.productName).not.toBeNull();
    expect(outbox.to(yohana.email).map((m) => m.subject)).toEqual([
      expect.stringMatching(/^\[Stok habis\]/),
      expect.stringMatching(/^\[Penjualan turun\] Sentosa Mart Kemang ▼/),
    ]);

    const codes = async (user: typeof dewi) => (await listAlerts(ctx, user)).rows.map((a) => `${a.kind} ${a.storeCode}`);
    expect(await codes(yohana)).toEqual(["sales_drop JKT-01", "stockout JKT-01"]);
    expect(await codes(kemang)).toEqual(["sales_drop JKT-01", "stockout JKT-01"]);
    expect(await codes(bambang)).toEqual([]);
    expect(await codes(analyst)).toHaveLength(3);
    expect((await listAlerts(ctx, dewi, { kind: "late_store" })).rows.map((a) => a.storeCode)).toEqual(["JBR-01"]);
    expect((await listAlerts(ctx, dewi, { toMe: true })).rows.map((a) => a.kind)).toEqual(["late_store"]);
    expect((await listAlerts(ctx, yohana, { toMe: true })).total).toBe(2);
    expect((await listAlerts(ctx, analyst, { toMe: true })).total).toBe(0);

    const now = at("21:05");
    expect(await countAlertsNeedingAttention(ctx, dewi, { now })).toBe(2);
    expect(await countAlertsNeedingAttention(ctx, yohana, { now })).toBe(1);
    expect(await countAlertsNeedingAttention(ctx, yohana, { now: new Date("2026-12-16T09:00:00+07:00") })).toBe(0);
    expect((await salesDropsToday(ctx, yohana, { now })).map((d) => d.storeId)).toEqual([id("JKT-01")]);
    expect(await salesDropsToday(ctx, bambang, { now })).toEqual([]);

    // Dago responds again: its Late Store Alert recovers.
    simulator.scenarios.respondAgain("JBR-01");
    await pullEverything(ctx, { storeId: id("JBR-01") }, at("21:10"));
    expect((await listAlerts(ctx, dewi, { kind: "late_store" })).rows[0].status).toBe("recovered");
    expect(await countAlertsNeedingAttention(ctx, dewi, { now })).toBe(1);
  });
});
