import { describe, expect, it } from "vitest";

import type { Member } from "@/lib/store-system/contract";
import { ctx, simulator } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";
import { line, scriptedStoreSystems } from "@/test/scripted-store-system";

import type { MonitoringContext } from "./context";
import { NotFoundError } from "./errors";
import { listInactiveMembers, memberShare, membersByHomeStore } from "./members";
import { listPullStatus, pullMembers, pullSales } from "./pulls";
import { listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026, 10:00 WIB. */
const T = new Date("2026-12-15T03:00:00Z");
const TODAY = { start: new Date("2026-12-14T17:00:00Z"), end: T };

const member = (cardNo: string, name: string, joinDate: string, homeStoreCode = "JKT-01", phone = "081200000000"): Member => ({
  cardNo,
  name,
  phone,
  joinDate,
  homeStoreCode,
});

async function givenStores(scripted?: Parameters<typeof scriptedStoreSystems>[0]) {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  const c: MonitoringContext = scripted ? { ...ctx, storeSystems: scriptedStoreSystems(scripted) } : ctx;
  return { id, c };
}

const countsOf = async (c: MonitoringContext, code: string) => {
  const { rows } = await membersByHomeStore(c, ALL_STORES_READER, { now: T });
  const row = rows.find((r) => r.storeCode === code)!;
  return { newMembers: row.newMembers, active: row.active, inactive: row.inactive, total: row.total };
};

describe("The Member Pull", () => {
  it("brings in every Member of each active Store the first time, then only those added or changed", async () => {
    const { id } = await givenStores();
    const expected = await simulator.storeSystem("JKT-01", "simulator-demo-token").members({ since: null, asOf: T });

    const results = await pullMembers(ctx, { allStores: true }, T);

    expect(results).toHaveLength(9);
    expect(results.every((r) => r.outcome === "success" && r.becameConnected)).toBe(true);
    expect(results.find((r) => r.storeCode === "JKT-01")!.recordCount).toBe(expected.length);
    expect((await countsOf(ctx, "JKT-01")).total).toBe(expected.length);
    const [status] = (await listPullStatus(ctx, ALL_STORES_READER)).filter((s) => s.storeId === id("JKT-01"));
    expect(status.lastSuccess.members).toEqual(T);

    const [again] = await pullMembers(ctx, { storeId: id("JKT-01") }, new Date(T.getTime() + 3_600_000));
    expect(again).toMatchObject({ outcome: "success", firstPull: false });
    expect(again.recordCount).toBeLessThan(5);
  });

  it("updates a Member that changed, and fails without saving when a Member's Home Store is unknown", async () => {
    const data = { "JKT-01": { members: [member("C1", "Siti Rahma", "2025-01-01")] } };
    const { id, c } = await givenStores(data);
    await pullMembers(c, { storeId: id("JKT-01") }, T);

    data["JKT-01"].members = [member("C1", "Siti Rahma", "2025-01-01", "JKT-01", "081399998888")];
    await pullMembers(c, { storeId: id("JKT-01") }, new Date(T.getTime() + 60_000));
    const { rows } = await listInactiveMembers(c, ALL_STORES_READER, { now: T });
    expect(rows.map((r) => r.phone)).toEqual(["081399998888"]);

    data["JKT-01"].members = [member("C2", "Agus", "2025-01-01", "XXX-99")];
    const [failed] = await pullMembers(c, { storeId: id("JKT-01") }, new Date(T.getTime() + 120_000));
    expect(failed).toMatchObject({ outcome: "failed", error: "Kode toko tidak dikenal: XXX-99" });
    expect((await countsOf(c, "JKT-01")).total).toBe(1);
  });
});

describe("Member figures", () => {
  /** JKT-01 Members at the edges of the 30- and 60-day windows, with purchases at JKT-01 and JKT-02. */
  const script = () => ({
    "JKT-01": {
      members: [
        member("A", "Ayu Lestari", "2026-12-01"),
        member("B", "Bayu Pratama", "2026-11-15"),
        member("C", "Citra Utami", "2026-11-14"),
        member("D", "Dimas Wibowo", "2026-10-16"),
        member("E", "Eko Saputra", "2026-10-15", "JKT-01", "0857 2210 6684"),
        member("F", "Fitri Hakim", "2025-01-01"),
        member("G", "Galih Siregar", "2025-01-01"),
        member("H", "Hadi Santoso", "2025-01-01", "JKT-01", "081344719093"),
      ],
      lines: [
        line("2026-12-10 12:00", 40_000, { card: "F" }),
        line("2026-09-20 12:00", 25_000, { card: "H" }),
        // A return is not a purchase.
        line("2026-12-01 12:00", -10_000, { card: "H", type: "return" }),
        line("2026-12-15 08:00", 40_000, { card: "F" }),
        line("2026-12-15 09:00", 60_000),
      ],
    },
    "JKT-02": {
      lines: [line("2026-11-20 12:00", 30_000, { card: "G" }), line("2026-12-15 09:30", 50_000)],
    },
    "JBR-01": {
      members: [member("J", "Joko Susanti", "2025-05-05", "JBR-01")],
      lines: [line("2026-12-15 08:30", 60_000, { card: "J" }), line("2026-12-15 09:30", 240_000)],
    },
  });

  async function givenScriptedMembers() {
    const stores = await givenStores(script());
    await pullSales(stores.c, { allStores: true }, T);
    await pullMembers(stores.c, { allStores: true }, T);
    return stores;
  }

  it("counts New Members apart from Active and Inactive, with Last Activity from purchases at any Store", async () => {
    const { c } = await givenScriptedMembers();

    // A, B joined within 30 days; C, D within 60; F bought at home, G at JKT-02; E and H not for over 60 days.
    expect(await countsOf(c, "JKT-01")).toEqual({ newMembers: 2, active: 4, inactive: 2, total: 8 });
    expect(await countsOf(c, "JBR-01")).toEqual({ newMembers: 0, active: 1, inactive: 0, total: 1 });
    const { totals } = await membersByHomeStore(c, ALL_STORES_READER, { now: T });
    expect(totals).toEqual({ newMembers: 2, active: 5, inactive: 2, total: 9 });
  });

  it("lists Inactive Members with their Last Activity, searchable by name or phone", async () => {
    const { c } = await givenScriptedMembers();

    const all = await listInactiveMembers(c, ALL_STORES_READER, { now: T });
    expect(all.total).toBe(2);
    expect(all.rows.map((r) => [r.name, r.lastActivity, r.lastPurchase, r.daysInactive])).toEqual([
      ["Eko Saputra", "2026-10-15", null, 61],
      ["Hadi Santoso", "2026-09-20", "2026-09-20", 86],
    ]);
    const byName = await listInactiveMembers(c, ALL_STORES_READER, { now: T, search: "hadi" });
    expect(byName.rows.map((r) => r.name)).toEqual(["Hadi Santoso"]);
    const byPhone = await listInactiveMembers(c, ALL_STORES_READER, { now: T, search: "0857-2210" });
    expect(byPhone.rows.map((r) => r.name)).toEqual(["Eko Saputra"]);
    expect(await listInactiveMembers(c, ALL_STORES_READER, { now: T, search: "Budi" })).toEqual({ total: 0, rows: [] });
  });

  it("gives Member Share as Member Sales over Net Sales per Store, per Region and nationally", async () => {
    const { c, id } = await givenScriptedMembers();

    const share = await memberShare(c, ALL_STORES_READER, { range: TODAY });

    // JKT-01 40k of 100k, JKT-02 0 of 50k, JBR-01 60k of 300k.
    expect(share.national).toBeCloseTo(100 / 450);
    expect(share.regions.map((r) => [r.name, r.share])).toEqual([
      ["Jabodetabek", 40 / 150],
      ["Jawa Barat", 0.2],
      ["Jawa Timur", null],
    ]);
    expect(share.stores.find((s) => s.id === id("JKT-01"))!.share).toBeCloseTo(0.4);
    expect(share.stores.find((s) => s.id === id("JKT-02"))!.share).toBe(0);
  });

  it("applies Location Scope: a Regional Manager sees their Region without a national figure", async () => {
    const { c, id } = await givenScriptedMembers();
    const rm = await givenUser(c, { role: "regional_manager", region: "Jabodetabek" });
    const sm = await givenUser(c, { role: "store_manager", store: "JBR-01" });
    const jawaBarat = (await memberShare(c, ALL_STORES_READER, { range: TODAY })).regions.find((r) => r.name === "Jawa Barat")!;

    const rmCounts = await membersByHomeStore(c, rm, { now: T });
    expect(rmCounts.rows.map((r) => r.storeCode)).toEqual(["JKT-01", "JKT-02", "JKT-03"]);
    expect(rmCounts.totals.total).toBe(8);
    const rmShare = await memberShare(c, rm, { range: TODAY });
    expect(rmShare.national).toBeUndefined();
    expect(rmShare.regions.map((r) => r.name)).toEqual(["Jabodetabek"]);
    expect((await listInactiveMembers(c, rm, { now: T })).total).toBe(2);

    const smCounts = await membersByHomeStore(c, sm, { now: T });
    expect(smCounts.rows.map((r) => r.storeCode)).toEqual(["JBR-01"]);
    expect((await listInactiveMembers(c, sm, { now: T })).total).toBe(0);

    await expect(membersByHomeStore(c, rm, { now: T, regionId: jawaBarat.id })).rejects.toThrow(NotFoundError);
    await expect(listInactiveMembers(c, sm, { now: T, storeId: id("JKT-01") })).rejects.toThrow(NotFoundError);
  });
});
