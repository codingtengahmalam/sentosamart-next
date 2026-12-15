import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import type { ActingUser } from "./context";
import { NotFoundError } from "./errors";
import { prepareExport, type ExportParams, type ExportValue } from "./exports";
import { listInactiveMembers } from "./members";
import { pullEverything } from "./pulls";
import { salesByProduct, salesByStore } from "./sales";
import { listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026, 09:00 WIB. */
const NOW = new Date("2026-12-15T02:00:00Z");

async function givenPulledStores(codes: string[]) {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  const regionId = (code: string) => all.find((s) => s.code === code)!.regionId;
  for (const code of codes) await pullEverything(ctx, { storeId: id(code) }, NOW);
  return { id, regionId };
}

async function exported(user: ActingUser, table: string, params: ExportParams = {}) {
  const prepared = await prepareExport(ctx, user, table, params, NOW);
  const rows: ExportValue[][] = [];
  for await (const batch of prepared.batches) rows.push(...batch);
  return { ...prepared, rows };
}

describe("Exporting a page table", () => {
  it("gives the rows the page shows for the same filters, in the same order", async () => {
    const { id } = await givenPulledStores(["JKT-01", "JKT-02", "JBR-01"]);
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const analyst = await givenUser(ctx, { role: "bi_analyst" });

    // A Regional Manager's drill-down starts at their Region's Stores.
    const stores = await exported(yohana, "penjualan", { periode: "7-hari" });
    const shown = await salesByStore(ctx, yohana, { period: { choice: "7-hari" }, now: NOW, regionId: yohana.scope.kind === "region" ? yohana.scope.regionId : undefined });
    expect(stores.fileName).toBe("penjualan-jabodetabek-7-hari");
    expect(stores.columns.map((c) => c.header)).toEqual([
      "Toko",
      "Kode toko",
      "Wilayah",
      "Status",
      "Penjualan (Rp)",
      "Transaksi",
      "Perubahan vs sebelumnya (%)",
      "Porsi penjualan member (%)",
    ]);
    expect(stores.rows.map((r) => [r[1], r[4], r[5]])).toEqual(shown.map((s) => [s.code, s.netSales, s.transactions]));
    expect(stores.rowCount).toBe(3);

    const products = await exported(analyst, "penjualan", { toko: String(id("JBR-01")), periode: "30-hari" });
    const shownProducts = await salesByProduct(ctx, analyst, { period: { choice: "30-hari" }, now: NOW, storeId: id("JBR-01") });
    expect(products.fileName).toBe("penjualan-sentosa-mart-dago-30-hari");
    expect(products.rows.map((r) => [r[1], r[3], r[4]])).toEqual(shownProducts.map((p) => [p.code, p.quantity, p.netSales]));
    expect(products.rows.length).toBeGreaterThan(0);
  });

  it("streams every Inactive Member that matches the search, as the list shows them", async () => {
    await givenPulledStores(["JKT-01"]);
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const list = await listInactiveMembers(ctx, analyst, { now: NOW });
    expect(list.total).toBeGreaterThan(20);

    const all = await exported(analyst, "member-tidak-aktif");
    expect(all.rowCount).toBe(list.total);
    expect(all.rows.map((r) => r[0])).toEqual(list.rows.map((m) => m.cardNo));
    expect(all.fileName).toBe("member-tidak-aktif-semua-lokasi-2026-12-15");

    const name = list.rows[3].name.split(" ")[0];
    const searched = await listInactiveMembers(ctx, analyst, { now: NOW, search: name });
    const found = await exported(analyst, "member-tidak-aktif", { cari: name });
    expect(found.rows.map((r) => r[0])).toEqual(searched.rows.map((m) => m.cardNo));
    expect(found.rowCount).toBe(searched.total);
  });

  it("never exports rows outside the user's Location Scope, whatever the parameters say", async () => {
    const { id, regionId } = await givenPulledStores(["JKT-01", "JBR-01"]);
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    const kemang = await givenUser(ctx, { role: "store_manager", store: "JKT-01" });
    const admin = await givenUser(ctx, { role: "admin" });
    const dago = String(id("JBR-01"));
    const jawaBarat = String(regionId("JBR-01"));

    const refused: (() => Promise<unknown>)[] = [
      () => exported(yohana, "penjualan", { wilayah: jawaBarat }),
      () => exported(yohana, "penjualan", { toko: dago }),
      () => exported(yohana, "stok-habis", { toko: dago }),
      () => exported(yohana, "kedaluwarsa", { wilayah: jawaBarat }),
      () => exported(yohana, "level-stok", { toko: dago }),
      () => exported(yohana, "member-per-toko", { wilayah: jawaBarat }),
      () => exported(yohana, "member-tidak-aktif", { toko: dago }),
      () => exported(yohana, "status-data"),
      () => exported(kemang, "penjualan", { wilayah: String(regionId("JKT-01")) }),
      () => exported(kemang, "stockout-per-bulan-toko", { toko: dago }),
      () => exported(admin, "penjualan"),
      () => exported(yohana, "tidak-ada"),
    ];
    for (const attempt of refused) await expect(attempt()).rejects.toBeInstanceOf(NotFoundError);

    const kedaluwarsa = await exported(kemang, "kedaluwarsa");
    expect(new Set(kedaluwarsa.rows.map((r) => r[2]))).toEqual(new Set(["Sentosa Mart Kemang"]));
    const levels = await exported(yohana, "level-stok");
    expect(levels.fileName).toMatch(/^level-stok-sentosa-mart-kemang/);
    // Ordered as on the page: most Active Members first (only Kemang has Members), then by name.
    const members = await exported(yohana, "member-per-toko");
    expect(members.rows.map((r) => r[1])).toEqual(["JKT-01", "JKT-03", "JKT-02"]);
  });
});
