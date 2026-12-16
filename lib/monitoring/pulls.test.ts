import { describe, expect, it } from "vitest";

import { addBusinessDays, businessDayOf } from "@/lib/business-day";
import { ctx, simulator } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";

import { ValidationError } from "./errors";
import {
  checkSalesAccuracy,
  lastSalesPullAt,
  listPullStatus,
  pullSales,
  type PullProgress,
} from "./pulls";
import { dailyNetSales } from "./sales";
import { changeStoreRegion, deactivateStore, listRegionsForAdmin, listStoresForAdmin, updateStore } from "./stores-admin";

/** Tuesday 15 December 2026, 10:00 WIB. */
const REFERENCE_TIME = new Date("2026-12-15T03:00:00Z");
const hoursLater = (hours: number) => new Date(REFERENCE_TIME.getTime() + hours * 3_600_000);

async function storeId(code: string) {
  const admin = await givenUser(ctx, { role: "admin" });
  const store = (await listStoresForAdmin(ctx, admin)).find((s) => s.code === code)!;
  return { admin, store };
}

/** The simulator's own daily totals, as the Store System reports them. */
function storeSystemTotals(code: string, from: string, to: string, asOf: Date) {
  return simulator.storeSystem(code, "simulator-demo-token").dailyNetSales({ from, to, asOf });
}

describe("A Store's first sales Pull", () => {
  it("brings in 90 days of history and makes the Store connected", async () => {
    await givenDemoLocations(ctx);
    const { admin, store } = await storeId("JKT-01");

    const [result] = await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME);

    expect(result).toMatchObject({ storeCode: "JKT-01", outcome: "success", firstPull: true, becameConnected: true });
    const today = businessDayOf(REFERENCE_TIME);
    const from = addBusinessDays(today, -90);
    const ours = await dailyNetSales(ctx, ALL_STORES_READER, store.id, { from, to: today });
    expect(ours).toEqual(await storeSystemTotals("JKT-01", from, today, REFERENCE_TIME));
    expect(ours).toHaveLength(91);
    expect((await listStoresForAdmin(ctx, admin)).find((s) => s.id === store.id)?.status).toBe("connected");
  });

  it("locks the Store's Region", async () => {
    await givenDemoLocations(ctx);
    const { admin, store } = await storeId("JKT-01");
    const otherRegion = (await listRegionsForAdmin(ctx, admin)).find((r) => r.name === "Jawa Barat")!;

    await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME);

    await expect(changeStoreRegion(ctx, admin, store.id, otherRegion.id)).rejects.toThrow(ValidationError);
    expect((await listStoresForAdmin(ctx, admin)).find((s) => s.id === store.id)).toMatchObject({
      regionName: "Jabodetabek",
      canChangeRegion: false,
    });
  });

  it("reports progress while the history is fetched", async () => {
    await givenDemoLocations(ctx);
    const { store } = await storeId("JKT-01");
    const events: PullProgress[] = [];

    await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME, { onProgress: (e) => events.push(e) });

    const history = events.filter((e) => e.phase === "history");
    expect(history.length).toBeGreaterThan(1);
    expect(history.at(-1)).toMatchObject({ storeCode: "JKT-01", daysDone: 91, daysTotal: 91 });
    expect(events.at(-1)).toMatchObject({ phase: "done", result: { outcome: "success" } });
  });
});

describe("Later sales Pulls", () => {
  it("bring in the sales since the last Pull", async () => {
    await givenDemoLocations(ctx);
    const { store } = await storeId("JKT-01");
    const today = businessDayOf(REFERENCE_TIME);

    await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME);
    const [result] = await pullSales(ctx, { storeId: store.id }, hoursLater(4));

    expect(result).toMatchObject({ outcome: "success", firstPull: false, becameConnected: false });
    expect(await dailyNetSales(ctx, ALL_STORES_READER, store.id, { from: today, to: today })).toEqual(
      await storeSystemTotals("JKT-01", today, today, hoursLater(4)),
    );
  });

  it("never count a sale twice when the same window is pulled again", async () => {
    await givenDemoLocations(ctx);
    const { store } = await storeId("JKT-01");
    const evening = hoursLater(8);
    const from = addBusinessDays(businessDayOf(evening), -90);
    const to = businessDayOf(evening);
    // A later Pull re-reads the last hour; make sure that hour has sales.
    const lastHour = await simulator
      .storeSystem("JKT-01", "simulator-demo-token")
      .salesLines({ since: hoursLater(7), asOf: evening });
    expect(lastHour.length).toBeGreaterThan(0);

    await pullSales(ctx, { storeId: store.id }, evening);
    const once = await dailyNetSales(ctx, ALL_STORES_READER, store.id, { from, to });
    const [again] = await pullSales(ctx, { storeId: store.id }, evening);

    expect(again.recordCount).toBe(lastHour.length);
    expect(await dailyNetSales(ctx, ALL_STORES_READER, store.id, { from, to })).toEqual(once);
  });
});

describe("Pulling all Stores", () => {
  it("pulls every active Store one by one and reports each Store", async () => {
    await givenDemoLocations(ctx);

    const results = await pullSales(ctx, { allStores: true }, REFERENCE_TIME);

    expect(results.map((r) => r.storeCode)).toEqual([
      "JBR-01", "JBR-02", "JBR-03", "JKT-01", "JKT-02", "JKT-03", "JTM-01", "JTM-02", "JTM-03",
    ]);
    expect(results.every((r) => r.outcome === "success")).toBe(true);
  });

  it("records a failed Pull with its error and goes on with the other Stores", async () => {
    await givenDemoLocations(ctx);
    const { admin, store } = await storeId("JBR-02");
    await updateStore(ctx, admin, store.id, { name: store.name, storeSystemUrl: store.storeSystemUrl, accessToken: "salah" });

    const results = await pullSales(ctx, { allStores: true }, REFERENCE_TIME);

    const failed = results.find((r) => r.storeCode === "JBR-02");
    expect(failed).toMatchObject({ outcome: "failed", becameConnected: false });
    expect(failed?.error).toMatch(/token/i);
    expect(results.filter((r) => r.outcome === "success")).toHaveLength(8);
    const status = (await listPullStatus(ctx, ALL_STORES_READER)).find((s) => s.storeCode === "JBR-02");
    expect(status).toMatchObject({
      storeStatus: "not_connected",
      lastSuccess: { sales: null },
      lastFailure: { kind: "sales", referenceTime: REFERENCE_TIME },
    });
    expect(status?.lastFailure?.error).toMatch(/token/i);
    expect((await listStoresForAdmin(ctx, admin)).find((s) => s.id === store.id)?.status).toBe("not_connected");
  });

  it("skips Deactivated Stores", async () => {
    await givenDemoLocations(ctx);
    const { admin, store } = await storeId("JTM-03");
    await deactivateStore(ctx, admin, store.id);

    const all = await pullSales(ctx, { allStores: true }, REFERENCE_TIME);
    const [one] = await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME);

    expect(all.map((r) => r.storeCode)).not.toContain("JTM-03");
    expect(one).toMatchObject({ storeCode: "JTM-03", outcome: "skipped" });
    const status = (await listPullStatus(ctx, ALL_STORES_READER)).find((s) => s.storeCode === "JTM-03");
    expect(status).toMatchObject({ lastSuccess: { sales: null }, lastFailure: null });
  });
});

describe("Sales accuracy", () => {
  it("matches every Store's own daily Net Sales total for every Business Day", async () => {
    await givenDemoLocations(ctx);
    const results = await pullSales(ctx, { allStores: true }, REFERENCE_TIME);
    const today = businessDayOf(REFERENCE_TIME);

    for (const result of results) {
      const accuracy = await checkSalesAccuracy(
        ctx,
        result.storeId,
        { from: addBusinessDays(today, -90), to: today },
        REFERENCE_TIME,
      );
      expect(accuracy.days).toHaveLength(91);
      expect(accuracy.lowestMatch).toBeGreaterThanOrEqual(0.995);
      expect(accuracy.lowestMatch).toBe(1);
    }
  });
});

describe("The last successful sales Pull", () => {
  it("is shown for the Stores a user may see", async () => {
    await givenDemoLocations(ctx);
    const { store } = await storeId("JKT-01");
    const jakarta = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const surabaya = await givenUser(ctx, { role: "store_manager", store: "JTM-01" });

    expect(await lastSalesPullAt(ctx, jakarta)).toBeNull();
    await pullSales(ctx, { storeId: store.id }, REFERENCE_TIME);

    expect(await lastSalesPullAt(ctx, jakarta)).toEqual(REFERENCE_TIME);
    expect(await lastSalesPullAt(ctx, surabaya)).toBeNull();
  });
});
