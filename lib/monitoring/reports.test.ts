import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";
import type { Member, StockBatch } from "@/lib/store-system/contract";
import { line, scriptedStoreSystems, type ScriptedStore } from "@/test/scripted-store-system";

import type { MonitoringContext } from "./context";
import { checkLateStores } from "./late";
import { pullEverything, pullMembers, pullSales, pullStock } from "./pulls";
import { salesByProduct, salesByRegion, salesSummary } from "./sales";
import { NotFoundError, ValidationError } from "./errors";
import { RangeTooLongError, reportData } from "./reports";
import { listStoresForAdmin } from "./stores-admin";

/** A WIB moment, e.g. `at("2026-12-15 09:00")`. */
const at = (wib: string) => new Date(`${wib.replace(" ", "T")}:00+07:00`);
/** The Report range of these tests: Tuesday 8 to Monday 14 December 2026. */
const WEEK = { from: "2026-12-08", to: "2026-12-14" };
const NOW = at("2026-12-15 10:00");

async function givenScriptedStores(stores: Record<string, ScriptedStore>) {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  const regionId = (name: string) => all.find((s) => s.regionName === name)!.regionId;
  const c: MonitoringContext = { ...ctx, storeSystems: scriptedStoreSystems(stores) };
  return { id, regionId, c };
}

describe("Report data", () => {
  it("totals Net Sales against the previous period of the same length, per Region (or per Store for one Region), with Member Share", async () => {
    const { id, regionId, c } = await givenScriptedStores({
      "JKT-01": {
        lines: [
          line("2026-12-08 09:00", 100_000, { card: "M1" }),
          line("2026-12-14 21:00", 50_000),
          line("2026-12-07 23:59", 120_000), // the previous 7 days
          line("2026-12-15 08:00", 999_000), // after the range
        ],
      },
      "JKT-02": { lines: [line("2026-12-01 00:00", 80_000)] }, // only the previous period
      "JBR-01": { lines: [line("2026-12-10 12:00", 30_000)] },
      "JTM-01": { lines: [line("2026-12-11 12:00", 20_000), line("2026-12-12 12:00", -5_000, { type: "return" })] },
    });
    await pullSales(c, { allStores: true }, NOW);

    const all = await reportData(ctx, ALL_STORES_READER, { scope: { kind: "all" }, range: WEEK }, NOW);
    expect(all.scope.label).toBe("Semua toko");
    expect(all.previousRange).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(all.sales.netSales).toBe(195_000);
    expect(all.sales.previousNetSales).toBe(200_000);
    expect(all.sales.change).toBeCloseTo(-0.025);
    expect(all.sales.memberShare).toBeCloseTo(100_000 / 195_000);
    expect(all.breakdown?.level).toBe("region");
    expect(all.breakdown?.rows.map((r) => [r.name, r.storeCount, r.netSales, r.change])).toEqual([
      ["Jabodetabek", 3, 150_000, -0.25],
      ["Jawa Barat", 3, 30_000, null],
      ["Jawa Timur", 3, 15_000, null],
    ]);
    expect(all.breakdown?.rows[0].share).toBeCloseTo(150_000 / 195_000);

    const region = await reportData(
      ctx,
      ALL_STORES_READER,
      { scope: { kind: "region", regionId: regionId("Jabodetabek") }, range: WEEK },
      NOW,
    );
    expect(region.scope.label).toBe("Jabodetabek");
    expect(region.sales.netSales).toBe(150_000);
    expect(region.breakdown?.level).toBe("store");
    expect(region.breakdown?.rows.map((r) => [r.name, r.netSales, r.change])).toEqual([
      ["Sentosa Mart Kemang", 150_000, 150_000 / 120_000 - 1],
      ["Sentosa Mart BSD", 0, null],
      ["Sentosa Mart Kelapa Gading", 0, -1],
    ]);

    const store = await reportData(
      ctx,
      ALL_STORES_READER,
      { scope: { kind: "store", storeId: id("JTM-01") }, range: WEEK },
      NOW,
    );
    expect(store.scope.label).toBe("Sentosa Mart Darmo");
    expect(store.sales.netSales).toBe(15_000);
    expect(store.breakdown).toBeNull();
  });

  it("lists the 10 best products and the 10 slowest of those carried in the range, zero sellers included, ties by product code", async () => {
    const code = (n: number) => `SM${String(n).padStart(5, "0")}`;
    const batch = (n: number, quantity: number): StockBatch => ({
      batchNo: `${code(n)}-A`,
      productCode: code(n),
      quantity,
      expiryDate: "2027-06-01",
    });
    // SM00001 sells 12.000 down to SM00012 at 1.000; SM00013 ties SM00012.
    const sold = Array.from({ length: 12 }, (_, i) => line("2026-12-09 10:00", (12 - i) * 1_000, { productCode: code(i + 1) }));
    const { id, c } = await givenScriptedStores({
      "JKT-01": {
        lines: [
          ...sold,
          line("2026-12-10 10:00", 1_000, { productCode: code(13) }),
          line("2026-12-01 10:00", 50_000, { productCode: code(60) }), // sold before the range only
        ],
        stock: (asOf) =>
          asOf < at("2026-12-08 00:00")
            ? [batch(40, 5), batch(41, 0)] // SM00040 is in stock when the range starts
            : [batch(20, 3), batch(21, 1), batch(22, 7), batch(40, 0)],
      },
    });
    await pullSales(c, { storeId: id("JKT-01") }, NOW);
    await pullStock(c, { storeId: id("JKT-01") }, at("2026-12-05 08:00"));
    await pullStock(c, { storeId: id("JKT-01") }, at("2026-12-10 08:00"));

    const report = await reportData(
      ctx,
      ALL_STORES_READER,
      { scope: { kind: "store", storeId: id("JKT-01") }, range: WEEK },
      NOW,
    );
    expect(report.topProducts.map((p) => [p.code, p.netSales])).toEqual(
      Array.from({ length: 10 }, (_, i) => [code(i + 1), (12 - i) * 1_000]),
    );
    expect(report.slowestProducts.map((p) => [p.code, p.netSales])).toEqual([
      [code(20), 0],
      [code(21), 0],
      [code(22), 0],
      [code(40), 0],
      [code(12), 1_000],
      [code(13), 1_000],
      [code(11), 2_000],
      [code(10), 3_000],
      [code(9), 4_000],
      [code(8), 5_000],
    ]);
  });

  it("counts Stockouts started in the range, lists Expiring Soon products, counts Members at the range's end and lists Stores late during it", async () => {
    const member = (cardNo: string, joinDate: string): Member => ({
      cardNo,
      name: cardNo,
      phone: "0811",
      joinDate,
      homeStoreCode: "JKT-01",
    });
    const { id, regionId, c } = await givenScriptedStores({
      "JKT-01": {
        members: [
          member("NEW", "2026-12-01"), // New at 14 December
          member("ACTIVE", "2026-06-01"),
          member("INACTIVE", "2026-01-02"),
          member("LATER", "2026-12-15"), // joined after the range
        ],
        lines: [line("2026-12-10 10:00", 10_000, { card: "ACTIVE" })],
        stock: (asOf) => [
          { batchNo: "A1", productCode: "SM00050", quantity: asOf < at("2026-12-09 00:00") ? 4 : 0, expiryDate: "2027-01-01" },
          { batchNo: "B1", productCode: "SM00051", quantity: asOf < at("2026-12-07 12:00") ? 4 : 0, expiryDate: "2027-01-01" },
          { batchNo: "C1", productCode: "SM00052", quantity: 6, expiryDate: "2026-12-18" },
          { batchNo: "C2", productCode: "SM00052", quantity: 2, expiryDate: "2026-12-20" },
          { batchNo: "D1", productCode: "SM00053", quantity: 9, expiryDate: "2026-12-30" },
        ],
      },
    });
    const pull = (code: string, wib: string) => pullEverything(c, { storeId: id(code) }, at(wib));
    // Every Store is late from 7 December 11.00 (A). JKT-02 catches up before the range;
    // JKT-01 catches up on 8 December, is late again from 10 December (B); JKT-03 never
    // catches up; JKT-02 is late again only after the range.
    await pullEverything(c, { allStores: true }, at("2026-12-07 08:00"));
    await checkLateStores(c, at("2026-12-07 11:00"));
    await pullStock(c, { storeId: id("JKT-01") }, at("2026-12-07 20:00"));
    await pull("JKT-02", "2026-12-07 23:00");
    await pull("JKT-01", "2026-12-08 09:00");
    await pull("JKT-02", "2026-12-10 07:00");
    await checkLateStores(c, at("2026-12-10 08:00"));
    await pull("JKT-02", "2026-12-14 23:00");
    await checkLateStores(c, at("2026-12-15 02:00"));
    await pullMembers(c, { storeId: id("JKT-01") }, at("2026-12-09 08:00"));
    await pullStock(c, { storeId: id("JKT-01") }, at("2026-12-09 08:00"));
    await pullSales(c, { storeId: id("JKT-01") }, at("2026-12-15 09:00"));

    const report = await reportData(
      ctx,
      ALL_STORES_READER,
      { scope: { kind: "region", regionId: regionId("Jabodetabek") }, range: WEEK },
      NOW,
    );
    expect(report.stockouts).toBe(1); // SM00050 from 9 December; SM00051 started before the range
    expect(report.expiringSoon.map((p) => [p.code, p.batches, p.quantity, p.earliestExpiry])).toEqual([
      ["SM00052", 2, 8, "2026-12-18"],
    ]);
    expect(report.members).toEqual({ newMembers: 1, active: 1, inactive: 1, total: 3 });
    expect(report.lateStores.map((s) => [s.code, s.latePeriods])).toEqual([
      ["JKT-01", 2],
      ["JKT-03", 1],
    ]);
    expect(report.lateNow).toBe(3); // every Jabodetabek Store is late as the Report is made
  });

  it("refuses a scope outside the user's Location Scope like a missing one, and ranges over 3 months", async () => {
    const { id, regionId } = await givenScriptedStores({});
    const rm = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const sm = await givenUser(ctx, { role: "store_manager", store: "JTM-01" });
    const admin = await givenUser(ctx, { role: "admin" });
    const ask = (user: typeof rm, scope: Parameters<typeof reportData>[2]["scope"], range = WEEK) => () =>
      reportData(ctx, user, { scope, range }, NOW);

    await expect(ask(rm, { kind: "region", regionId: regionId("Jabodetabek") })()).resolves.toBeDefined();
    await expect(ask(rm, { kind: "store", storeId: id("JKT-02") })()).resolves.toBeDefined();
    await expect(ask(sm, { kind: "store", storeId: id("JTM-01") })()).resolves.toBeDefined();
    for (const refused of [
      ask(rm, { kind: "all" }),
      ask(rm, { kind: "region", regionId: regionId("Jawa Barat") }),
      ask(rm, { kind: "store", storeId: id("JBR-01") }),
      ask(rm, { kind: "store", storeId: 999_999 }),
      ask(sm, { kind: "region", regionId: regionId("Jawa Timur") }),
      ask(sm, { kind: "store", storeId: id("JTM-02") }),
      ask(admin, { kind: "all" }),
    ]) {
      await expect(refused()).rejects.toBeInstanceOf(NotFoundError);
    }

    const all = { kind: "all" } as const;
    await expect(ask(rm, { kind: "region", regionId: regionId("Jabodetabek") }, { from: "2026-09-15", to: "2026-12-14" })()).resolves.toBeDefined();
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-09-15", to: "2026-12-15" })()).rejects.toBeInstanceOf(RangeTooLongError);
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-09-01", to: "2026-11-30" })()).resolves.toBeDefined();
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-09-01", to: "2026-12-01" })()).rejects.toBeInstanceOf(RangeTooLongError);
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-12-10", to: "2026-12-09" })()).rejects.toBeInstanceOf(ValidationError);
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-12-10", to: "2026-12-16" })()).rejects.toBeInstanceOf(ValidationError);
    await expect(ask(ALL_STORES_READER as typeof rm, all, { from: "2026-02-30", to: "2026-03-02" })()).rejects.toBeInstanceOf(ValidationError);
  });

  it("agrees with the sales dashboards on simulator data", async () => {
    await givenDemoLocations(ctx);
    await pullSales(ctx, { allStores: true }, NOW);
    const filter = { period: { choice: "pilih" as const, ...WEEK }, now: NOW };

    const report = await reportData(ctx, ALL_STORES_READER, { scope: { kind: "all" }, range: WEEK }, NOW);
    const summary = await salesSummary(ctx, ALL_STORES_READER, filter);
    expect(report.sales.netSales).toBe(summary.figures.netSales);
    expect(report.sales.memberShare).toBeCloseTo(summary.figures.memberShare!);
    const regions = await salesByRegion(ctx, ALL_STORES_READER, filter);
    expect(report.breakdown?.rows.map((r) => [r.name, r.netSales])).toEqual(regions.map((r) => [r.name, r.netSales]));
    const products = await salesByProduct(ctx, ALL_STORES_READER, filter, { limit: 10 });
    expect(report.topProducts.map((p) => p.code)).toEqual(products.map((p) => p.code));

    const before = await salesSummary(ctx, ALL_STORES_READER, {
      period: { choice: "pilih", from: "2026-12-01", to: "2026-12-07" },
      now: NOW,
    });
    expect(report.sales.previousNetSales).toBe(before.figures.netSales);
  });
});
