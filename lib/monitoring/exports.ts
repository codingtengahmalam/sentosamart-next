import { businessDayOf, startOfBusinessDay } from "@/lib/business-day";
import { formatDateShort, formatMonthShort, formatTime } from "@/lib/format";

import { listAlerts, type AlertRow } from "./alert-history";
import type { ActingUser, MonitoringContext } from "./context";
import { NotFoundError } from "./errors";
import { listDataStatus, type DataStatus } from "./late";
import { memberShare, membersByHomeStore, streamInactiveMembers } from "./members";
import {
  resolveSalesLevel,
  salesByProduct,
  salesByRegion,
  salesByStore,
  type SalesPeriod,
  type SalesRow,
} from "./sales";
import { liveStoresIn, type LocationFilter } from "./scope";
import { listExpiringSoon, listOutOfStock, stockLevels, stockoutsPerMonth, type AlertDelivery } from "./stock";

/**
 * How a column is written: numbers stay numbers in both formats (Rupiah as
 * whole Rupiah, percentages as percent with one decimal), `date` is a WIB
 * Business Day `2026-12-16`, `datetime` an instant shown in WIB.
 */
export type ExportColumnType = "text" | "integer" | "rupiah" | "percent" | "date" | "datetime";
export type ExportColumn = { header: string; type: ExportColumnType };
export type ExportValue = string | number | Date | null;

/** One table, ready to be written: its rows come in batches, in the page's order. */
export type PreparedExport = {
  /** Without extension, e.g. `penjualan-semua-lokasi-30-hari`. */
  fileName: string;
  columns: ExportColumn[];
  rowCount: number;
  batches: AsyncIterable<ExportValue[][]>;
};

/** The query parameters of the page the table is on (`wilayah`, `toko`, `periode`, `cari`, …). */
export type ExportParams = Record<string, string | undefined>;

/** The tables that can be exported, by the slug in the download URL. */
export const EXPORT_TABLES = [
  "penjualan",
  "stok-habis",
  "kedaluwarsa",
  "stockout-per-bulan-wilayah",
  "stockout-per-bulan-toko",
  "level-stok",
  "member-per-toko",
  "member-tidak-aktif",
  "status-data",
  "alert",
] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number];

const VIEWERS = ["bi_lead", "bi_analyst", "regional_manager", "store_manager"] as const;

// ---------------------------------------------------------------------------
// Parameters and names

const SALES_PERIODS = ["hari-ini", "7-hari", "30-hari", "bulan-ini", "pilih"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Same reading as the Penjualan page: anything unknown is today. */
function salesPeriod(params: ExportParams): SalesPeriod {
  const choice = params.periode as SalesPeriod["choice"] | undefined;
  if (!choice || !SALES_PERIODS.includes(choice)) return { choice: "hari-ini" };
  if (choice === "pilih") {
    const { dari: from, sampai: to } = params;
    if (!from || !to || !DAY.test(from) || !DAY.test(to)) return { choice: "hari-ini" };
    return { choice, from, to };
  }
  return { choice };
}

const periodSlug = (period: SalesPeriod) =>
  period.choice === "pilih" ? `${period.from}-sampai-${period.to}` : period.choice;

/** A malformed id is kept, so the scoped read answers not found. */
const idParam = (value: string | undefined) => (value === undefined || value === "" ? undefined : Number(value));

const location = (params: ExportParams): LocationFilter => ({
  regionId: idParam(params.wilayah),
  storeId: idParam(params.toko),
});

export function slug(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** `semua-lokasi`, `jabodetabek` or `sentosa-mart-kemang`: the narrowest place the rows cover. */
async function placeSlug(ctx: MonitoringContext, user: ActingUser, filter: LocationFilter): Promise<string> {
  const stores = await liveStoresIn(ctx, user, filter);
  if (filter.storeId !== undefined || user.scope.kind === "store") return slug(stores[0]?.name ?? "toko");
  if (filter.regionId !== undefined || user.scope.kind === "region") return slug(stores[0]?.regionName ?? "wilayah");
  return "semua-lokasi";
}

const percent = (ratio: number | null) => (ratio === null ? null : Math.round(ratio * 1000) / 10);

async function* once<T>(rows: T[]): AsyncIterable<T[]> {
  if (rows.length > 0) yield rows;
}

function fromRows(fileName: string, columns: ExportColumn[], rows: ExportValue[][]): PreparedExport {
  return { fileName, columns, rowCount: rows.length, batches: once(rows) };
}

const ALERT_DELIVERY: Record<AlertDelivery["status"], string> = {
  sent: "Terkirim",
  failed: "Gagal",
  no_recipients: "Tanpa penerima",
  none: "",
};

// ---------------------------------------------------------------------------
// The tables

const salesColumns = (comparison: string): ExportColumn[] => [
  { header: "Penjualan (Rp)", type: "rupiah" },
  { header: "Transaksi", type: "integer" },
  { header: `Perubahan vs ${comparison} (%)`, type: "percent" },
  { header: "Porsi penjualan member (%)", type: "percent" },
];
const salesValues = (r: SalesRow): ExportValue[] => [r.netSales, r.transactions, percent(r.change), percent(r.memberShare)];

/** The Penjualan drill-down table at the level the parameters ask for. */
async function salesTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const level = await resolveSalesLevel(ctx, user, location(params));
  const period = salesPeriod(params);
  const comparison = period.choice === "hari-ini" ? "rata-rata" : "sebelumnya";
  const suffix = periodSlug(period);
  if (level.kind === "regions") {
    const rows = await salesByRegion(ctx, user, { period, now });
    return fromRows(
      `penjualan-${await placeSlug(ctx, user, {})}-${suffix}`,
      [{ header: "Wilayah", type: "text" }, { header: "Toko", type: "integer" }, ...salesColumns(comparison)],
      rows.map((r) => [r.name, r.storeCount, ...salesValues(r)]),
    );
  }
  if (level.kind === "stores") {
    const rows = await salesByStore(ctx, user, { period, now, regionId: level.region.id });
    return fromRows(
      `penjualan-${slug(level.region.name)}-${suffix}`,
      [
        { header: "Toko", type: "text" },
        { header: "Kode toko", type: "text" },
        { header: "Wilayah", type: "text" },
        { header: "Status", type: "text" },
        ...salesColumns(comparison),
      ],
      rows.map((r) => [r.name, r.code, r.regionName, r.status === "not_connected" ? "Toko baru" : "Terhubung", ...salesValues(r)]),
    );
  }
  const rows = await salesByProduct(ctx, user, { period, now, storeId: level.store.id });
  return fromRows(
    `penjualan-${slug(level.store.name)}-${suffix}`,
    [
      { header: "Produk", type: "text" },
      { header: "Kode produk", type: "text" },
      { header: "Kategori", type: "text" },
      { header: "Qty", type: "integer" },
      ...salesColumns(comparison),
    ],
    rows.map((r) => [r.name, r.code, r.category, r.quantity, ...salesValues(r)]),
  );
}

async function outOfStockTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const filter = location(params);
  const rows = await listOutOfStock(ctx, user, { ...filter, now });
  return fromRows(
    `stok-habis-${await placeSlug(ctx, user, filter)}-${businessDayOf(now)}`,
    [
      { header: "Produk", type: "text" },
      { header: "Kode produk", type: "text" },
      { header: "Kategori", type: "text" },
      { header: "Toko", type: "text" },
      { header: "Wilayah", type: "text" },
      { header: "Habis sejak", type: "datetime" },
      { header: "Alert email", type: "text" },
      { header: "Stok diperbarui", type: "datetime" },
      { header: "Rata-rata terjual per hari yang sama", type: "integer" },
    ],
    rows.map((r) => [
      r.productName,
      r.productCode,
      r.category,
      r.storeName,
      r.regionName,
      r.since,
      ALERT_DELIVERY[r.alert.status],
      r.stockUpdatedAt,
      r.weekdayAverage,
    ]),
  );
}

async function expiringTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const filter = location(params);
  const rows = await listExpiringSoon(ctx, user, { ...filter, now });
  return fromRows(
    `kedaluwarsa-7-hari-${await placeSlug(ctx, user, filter)}-${businessDayOf(now)}`,
    [
      { header: "Produk", type: "text" },
      { header: "Kode produk", type: "text" },
      { header: "Toko", type: "text" },
      { header: "Wilayah", type: "text" },
      { header: "Batch", type: "text" },
      { header: "Jumlah", type: "integer" },
      { header: "Kedaluwarsa", type: "date" },
      { header: "Sisa hari", type: "integer" },
    ],
    rows.map((r) => [r.productName, r.productCode, r.storeName, r.regionName, r.batchNo, r.quantity, r.expiryDate, r.daysLeft]),
  );
}

async function stockoutsTable(
  ctx: MonitoringContext,
  user: ActingUser,
  params: ExportParams,
  now: Date,
  by: "wilayah" | "toko",
) {
  const filter = location(params);
  const data = await stockoutsPerMonth(ctx, user, { ...filter, now });
  const months = data.months.map((m) => ({ header: formatMonthShort(m), type: "integer" as const }));
  const total = { header: "Total", type: "integer" as const };
  const fileName = `stockout-per-bulan-per-${by}-${await placeSlug(ctx, user, filter)}`;
  return by === "wilayah"
    ? fromRows(
        fileName,
        [{ header: "Wilayah", type: "text" }, ...months, total],
        data.regions.map((r) => [r.name, ...r.counts, r.total]),
      )
    : fromRows(
        fileName,
        [{ header: "Toko", type: "text" }, { header: "Kode toko", type: "text" }, { header: "Wilayah", type: "text" }, ...months, total],
        data.stores.map((s) => [s.name, s.code, s.regionName, ...s.counts, s.total]),
      );
}

/** One Store's stock levels: the asked Store, or the first of the scope as on the page. */
async function stockLevelTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams) {
  const filter = location(params);
  const storeId = filter.storeId ?? (await liveStoresIn(ctx, user, filter))[0]?.id;
  if (storeId === undefined) throw new NotFoundError();
  const levels = await stockLevels(ctx, user, storeId);
  return fromRows(
    `level-stok-${slug(levels.store.name)}${levels.lastStockPullAt ? `-${businessDayOf(levels.lastStockPullAt)}` : ""}`,
    [
      { header: "Produk", type: "text" },
      { header: "Kode produk", type: "text" },
      { header: "Kategori", type: "text" },
      { header: "Stok", type: "integer" },
      { header: "Batch", type: "integer" },
      { header: "Kedaluwarsa terdekat", type: "date" },
      { header: "Status", type: "text" },
    ],
    levels.rows.map((r) => [
      r.productName,
      r.productCode,
      r.category,
      r.quantity,
      r.batchCount,
      r.nearestExpiry,
      r.outOfStock ? "Stok habis" : "Ada",
    ]),
  );
}

async function membersPerStoreTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const filter = location(params);
  const [{ rows }, share] = await Promise.all([
    membersByHomeStore(ctx, user, { ...filter, now }),
    memberShare(ctx, user, { ...filter, range: { start: startOfBusinessDay(businessDayOf(now)), end: now } }),
  ]);
  const shares = new Map(share.stores.map((s) => [s.id, s.share]));
  // The page's order: most Active Members first.
  const sorted = [...rows].sort((a, b) => b.active - a.active || a.storeName.localeCompare(b.storeName));
  return fromRows(
    `member-per-toko-${await placeSlug(ctx, user, filter)}-${businessDayOf(now)}`,
    [
      { header: "Toko", type: "text" },
      { header: "Kode toko", type: "text" },
      { header: "Wilayah", type: "text" },
      { header: "Baru 30 hari", type: "integer" },
      { header: "Aktif 60 hari", type: "integer" },
      { header: "Tidak aktif", type: "integer" },
      { header: "Total", type: "integer" },
      { header: "Porsi penjualan member hari ini (%)", type: "percent" },
    ],
    sorted.map((r) => [
      r.storeName,
      r.storeCode,
      r.regionName,
      r.newMembers,
      r.active,
      r.inactive,
      r.total,
      percent(shares.get(r.storeId) ?? null),
    ]),
  );
}

/** The Inactive Member list: every matching row, streamed from a database cursor. */
async function inactiveMembersTable(
  ctx: MonitoringContext,
  user: ActingUser,
  params: ExportParams,
  now: Date,
): Promise<PreparedExport> {
  const filter = location(params);
  // Read the way the Member page reads it.
  const search = params.cari?.trim().slice(0, 100) || undefined;
  const { total, batches } = await streamInactiveMembers(ctx, user, { ...filter, now, search });
  async function* values() {
    for await (const rows of batches) {
      yield rows.map((r): ExportValue[] => [
        r.cardNo,
        r.name,
        r.phone,
        r.homeStoreName,
        r.lastPurchase,
        r.lastActivity,
        r.daysInactive,
      ]);
    }
  }
  return {
    fileName: `member-tidak-aktif-${await placeSlug(ctx, user, filter)}${search ? `-${slug(search)}` : ""}-${businessDayOf(now)}`,
    columns: [
      { header: "No. kartu", type: "text" },
      { header: "Nama", type: "text" },
      { header: "Nomor HP", type: "text" },
      { header: "Toko terdaftar", type: "text" },
      { header: "Belanja terakhir", type: "date" },
      { header: "Aktivitas terakhir", type: "date" },
      { header: "Hari tanpa aktivitas", type: "integer" },
    ],
    rowCount: total,
    batches: values(),
  };
}

const DATA_STATUS: Record<DataStatus, string> = { late: "Telat", new: "Toko baru", on_time: "Tepat waktu" };
const STATUS_FILTER: Record<string, DataStatus> = { telat: "late", baru: "new", tepat: "on_time" };

async function dataStatusTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const status = params.status ? STATUS_FILTER[params.status] : undefined;
  const rows = (await listDataStatus(ctx, user)).filter((r) => !status || r.status === status);
  return fromRows(
    `status-data-toko${status ? `-${params.status}` : ""}-${businessDayOf(now)}`,
    [
      { header: "Toko", type: "text" },
      { header: "Kode toko", type: "text" },
      { header: "Wilayah", type: "text" },
      { header: "Penjualan terakhir", type: "datetime" },
      { header: "Stok terakhir", type: "datetime" },
      { header: "Member terakhir", type: "datetime" },
      { header: "Status", type: "text" },
      { header: "Telat sejak", type: "datetime" },
    ],
    rows.map((r) => [
      r.storeName,
      r.storeCode,
      r.regionName,
      r.lastSuccess.sales,
      r.lastSuccess.stock,
      r.lastSuccess.members,
      DATA_STATUS[r.status],
      r.late ? (r.late.lastSuccessAt ?? r.late.startedAt) : null,
    ]),
  );
}

const ALERT_FILTER: Record<string, AlertRow["kind"]> = {
  "stok-habis": "stockout",
  "penjualan-turun": "sales_drop",
  "data-telat": "late_store",
};
const ALERT_KIND: Record<AlertRow["kind"], string> = {
  stockout: "Stok habis",
  sales_drop: "Penjualan turun",
  late_store: "Data telat",
};

function alertEvent(a: AlertRow): string {
  if (a.kind === "stockout") return `${a.productName ?? "Produk"} habis`;
  if (a.kind === "sales_drop") {
    return a.salesDrop ? `Penjualan -${percent(Math.abs(a.salesDrop.change))}% dari rata-rata ${a.salesDrop.weekday}` : "Penjualan turun";
  }
  return a.lateSince
    ? `Tidak ada data baru sejak ${formatDateShort(a.lateSince)} ${formatTime(a.lateSince)} WIB`
    : "Data toko belum pernah lengkap";
}

async function alertTable(ctx: MonitoringContext, user: ActingUser, params: ExportParams, now: Date) {
  const kind = params.jenis ? ALERT_FILTER[params.jenis] : undefined;
  const { rows } = await listAlerts(ctx, user, { kind, limit: Number.MAX_SAFE_INTEGER });
  return fromRows(
    `alert${kind ? `-${params.jenis}` : ""}-${await placeSlug(ctx, user, {})}-${businessDayOf(now)}`,
    [
      { header: "Waktu", type: "datetime" },
      { header: "Jenis", type: "text" },
      { header: "Kejadian", type: "text" },
      { header: "Toko", type: "text" },
      { header: "Wilayah", type: "text" },
      { header: "Email ke", type: "text" },
      { header: "Status", type: "text" },
    ],
    rows.map((a) => [
      a.raisedAt,
      ALERT_KIND[a.kind],
      alertEvent(a),
      a.storeName,
      a.regionName,
      a.recipients.map((r) => (r.outcome === "failed" ? `${r.name} (gagal)` : r.name)).join(", "),
      a.status === "active" ? "Aktif" : a.status === "recovered" ? "Pulih" : "",
    ]),
  );
}

/**
 * Prepares the export of one page table for the user: the same scoped read
 * as the page with the same parameters, so a Region or Store outside the
 * user's Location Scope is not found here either. Tables limited to some
 * roles on their page are limited the same way.
 */
export async function prepareExport(
  ctx: MonitoringContext,
  user: ActingUser,
  table: string,
  params: ExportParams,
  now: Date,
): Promise<PreparedExport> {
  const viewer = (VIEWERS as readonly string[]).includes(user.role);
  if (!viewer) throw new NotFoundError();
  switch (table as ExportTable) {
    case "penjualan":
      return salesTable(ctx, user, params, now);
    case "stok-habis":
      return outOfStockTable(ctx, user, params, now);
    case "kedaluwarsa":
      return expiringTable(ctx, user, params, now);
    case "stockout-per-bulan-wilayah":
      return stockoutsTable(ctx, user, params, now, "wilayah");
    case "stockout-per-bulan-toko":
      return stockoutsTable(ctx, user, params, now, "toko");
    case "level-stok":
      return stockLevelTable(ctx, user, params);
    case "member-per-toko":
      return membersPerStoreTable(ctx, user, params, now);
    case "member-tidak-aktif":
      return inactiveMembersTable(ctx, user, params, now);
    case "status-data":
      if (user.scope.kind !== "all") throw new NotFoundError();
      return dataStatusTable(ctx, user, params, now);
    case "alert":
      return alertTable(ctx, user, params, now);
    default:
      throw new NotFoundError();
  }
}
