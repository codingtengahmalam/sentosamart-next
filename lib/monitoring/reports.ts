import { sql } from "drizzle-orm";

import { addBusinessDays, businessDayOf, businessDaysBetween, startOfBusinessDay, type BusinessDay } from "@/lib/business-day";

import type { ActingUser, MonitoringContext } from "./context";
import { NotFoundError, ValidationError } from "./errors";
import { slug } from "./exports";
import { memberCountsAt, type MemberCounts } from "./members";
import { EXPIRING_SOON_DAYS } from "./stock";
import { listVisibleStores, requireVisibleRegion, requireVisibleStore, type VisibleStore } from "./scope";

/** One PDF covers at most this many months (design README). */
export const MAX_REPORT_MONTHS = 3;

/** Glossary: Report. All Stores, one Region or one Store. */
export type ReportScope = { kind: "all" } | { kind: "region"; regionId: number } | { kind: "store"; storeId: number };

/** Business Days, both included. */
export type ReportRange = { from: BusinessDay; to: BusinessDay };

export type ReportRequest = { scope: ReportScope; range: ReportRange };

/** The range is longer than one PDF may cover ("Rentang terlalu panjang"). */
export class RangeTooLongError extends ValidationError {
  constructor() {
    super("Rentang terlalu panjang untuk satu PDF. Persempit jadi 3 bulan atau kurang.", "range");
    this.name = "RangeTooLongError";
  }
}

/** A Report's scope resolved against the user's Location Scope. */
export type ResolvedReportScope = {
  scope: ReportScope;
  /** "Semua toko", the Region's or the Store's name. */
  label: string;
  /** Every Store of the scope, Deactivated ones included: their history stays in Reports. */
  stores: VisibleStore[];
};

/**
 * The scope a user asks a Report for, or NotFoundError when it is outside
 * their Location Scope (or they are the Admin, who sees no Reports).
 */
export async function resolveReportScope(
  ctx: MonitoringContext,
  user: ActingUser,
  scope: ReportScope,
): Promise<ResolvedReportScope> {
  if (user.role === "admin") throw new NotFoundError();
  const visible = await listVisibleStores(ctx, user);
  switch (scope.kind) {
    case "all":
      if (user.scope.kind !== "all") throw new NotFoundError();
      return { scope, label: "Semua toko", stores: visible };
    case "region": {
      const region = await requireVisibleRegion(ctx, user, scope.regionId);
      return { scope, label: region.name, stores: visible.filter((s) => s.regionId === region.id) };
    }
    case "store": {
      const store = await requireVisibleStore(ctx, user, scope.storeId);
      return { scope, label: store.name, stores: [store] };
    }
  }
}

/** A real `YYYY-MM-DD` date (not 2026-02-30). */
/**
 * Reads every Store, for a scope authorised elsewhere: a signed print request
 * (checked against the asker when signed) or a Scheduled Report run.
 */
const SYSTEM_READER: ActingUser = { id: "system", name: "Sistem", email: "", role: "bi_lead", scope: { kind: "all" } };

/** A scope already checked against its reader: missing Regions or Stores are still not found. */
export function resolveAuthorisedScope(ctx: MonitoringContext, scope: ReportScope): Promise<ResolvedReportScope> {
  return resolveReportScope(ctx, SYSTEM_READER, scope);
}

/** `laporan-jabodetabek-2026-12-01-sampai-2026-12-14.pdf`. */
export function reportFileName(label: string, range: ReportRange): string {
  return `laporan-${slug(label)}-${range.from}-sampai-${range.to}.pdf`;
}

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** The same day `months` calendar months later, clamped to the month's last day. */
function addMonths(day: BusinessDay, months: number): BusinessDay {
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/**
 * Checks a Report range: real dates, in order, not after today, and shorter
 * than 3 months (1 January to 31 March is the longest from 1 January).
 */
export function validateReportRange(range: ReportRange, now: Date): ReportRange {
  if (!isDay(range.from) || !isDay(range.to)) throw new ValidationError("Isi tanggal dari dan sampai.", "range");
  if (range.from > range.to) throw new ValidationError("Tanggal dari harus sebelum tanggal sampai.", "range");
  if (range.to > businessDayOf(now)) throw new ValidationError("Tanggal sampai tidak boleh setelah hari ini.", "range");
  if (range.to >= addMonths(range.from, MAX_REPORT_MONTHS)) throw new RangeTooLongError();
  return range;
}

// ---------------------------------------------------------------------------
// Report data

export type ReportBreakdownRow = {
  id: number;
  name: string;
  /** Stores counted in a Region row: live ones, and Deactivated ones that sold in the range. */
  storeCount: number;
  netSales: number;
  /** Of the scope's Net Sales. */
  share: number | null;
  /** Against the previous period; null when it had no Net Sales. */
  change: number | null;
};

export type ReportData = {
  scope: { kind: ReportScope["kind"]; label: string };
  range: ReportRange;
  /** The period of the same length just before the range. */
  previousRange: ReportRange;
  generatedAt: Date;
  generatedBy: string;
  sales: {
    netSales: number;
    previousNetSales: number;
    change: number | null;
    memberNetSales: number;
    /** Member Sales ÷ Net Sales over the range. */
    memberShare: number | null;
  };
  /** Per Region for all Stores, per Store for one Region, none for one Store. */
  breakdown: { level: "region" | "store"; rows: ReportBreakdownRow[] } | null;
  /** The 10 best products by Net Sales over the range. */
  topProducts: ReportProduct[];
  /** The 10 slowest of the products carried in the range, zero sellers included. */
  slowestProducts: ReportProduct[];
  /** Stockouts that started in the range (counted where they start). */
  stockouts: number;
  /**
   * Expiring Soon products as the Report is made: stock is known only as of
   * the last stock Pull, so this is today's list, not the range's.
   */
  expiringSoon: ExpiringProduct[];
  /** New, Active and Inactive Members at the end of the range (or now, if earlier). */
  members: MemberCounts;
  /** Stores with a Late Period overlapping the range, most Late Periods first. */
  lateStores: LateStoreRow[];
  /** Stores of the scope late as the Report is made with data missing from the range: its figures are incomplete. */
  lateNow: number;
};

export type ExpiringProduct = {
  id: number;
  code: string;
  name: string;
  /** Expiring Soon batches in stock across the scope's live Stores. */
  batches: number;
  quantity: number;
  stores: number;
  earliestExpiry: BusinessDay;
};

export type LateStoreRow = { storeId: number; code: string; name: string; regionName: string; latePeriods: number };

export type ReportProduct = { id: number; code: string; name: string; netSales: number; quantity: number };

/** How many products each list of a Report shows. */
export const REPORT_PRODUCT_COUNT = 10;

const change = (current: number, previous: number) => (previous === 0 ? null : (current - previous) / Math.abs(previous));
const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);
const ids = (stores: VisibleStore[]) =>
  sql.join(
    stores.map((s) => sql`${s.id}::int`),
    sql`, `,
  );

/** The period of the same length that ends the day before `range` starts. */
export function previousRange(range: ReportRange): ReportRange {
  const days = businessDaysBetween(range.from, range.to).length;
  return { from: addBusinessDays(range.from, -days), to: addBusinessDays(range.from, -1) };
}

type StoreSums = { current: number; previous: number; member: number };

async function salesPerStore(ctx: MonitoringContext, stores: VisibleStore[], range: ReportRange, previous: ReportRange) {
  const sums = new Map<number, StoreSums>();
  if (stores.length === 0) return sums;
  const result = await ctx.db.execute<{ store_id: number; current: string; previous: string; member: string }>(sql`
    select store_id,
      coalesce(sum(net_amount) filter (where business_day >= ${range.from}::date), 0) as current,
      coalesce(sum(net_amount) filter (where business_day < ${range.from}::date), 0) as previous,
      coalesce(sum(net_amount) filter (where business_day >= ${range.from}::date and member_card_no is not null), 0) as member
    from sale_lines
    where store_id in (${ids(stores)}) and business_day between ${previous.from}::date and ${range.to}::date
    group by store_id
  `);
  for (const r of result.rows) {
    sums.set(Number(r.store_id), { current: Number(r.current), previous: Number(r.previous), member: Number(r.member) });
  }
  return sums;
}

/**
 * Products carried in the range somewhere in the scope: in stock on a stock
 * Pull during the range, in stock on the last stock Pull before it (so it
 * was on the shelf when the range began), or sold during the range.
 */
function carriedInRange(stores: VisibleStore[], range: ReportRange) {
  const { start, end } = rangeInstants(range);
  return sql`
    select product_id from stock_observations
    where store_id in (${ids(stores)}) and quantity > 0
      and observed_at >= ${start.toISOString()}::timestamptz and observed_at < ${end.toISOString()}::timestamptz
    union
    select product_id from (
      select distinct on (store_id, product_id) product_id, quantity
      from stock_observations
      where store_id in (${ids(stores)}) and observed_at < ${start.toISOString()}::timestamptz
      order by store_id, product_id, observed_at desc
    ) last_before where quantity > 0
    union
    select product_id from sale_lines
    where store_id in (${ids(stores)}) and business_day between ${range.from}::date and ${range.to}::date
  `;
}

async function productLists(ctx: MonitoringContext, stores: VisibleStore[], range: ReportRange) {
  if (stores.length === 0) return { topProducts: [], slowestProducts: [] };
  const result = await ctx.db.execute<{ id: number; code: string; name: string; net: string; quantity: string }>(sql`
    with sold as (
      select product_id, sum(net_amount) as net, sum(quantity) as quantity
      from sale_lines
      where store_id in (${ids(stores)}) and business_day between ${range.from}::date and ${range.to}::date
      group by product_id
    ),
    carried as (${carriedInRange(stores, range)})
    select p.id, p.code, p.name, coalesce(s.net, 0) as net, coalesce(s.quantity, 0) as quantity
    from carried c
    join products p on p.id = c.product_id
    left join sold s on s.product_id = c.product_id
  `);
  const all = result.rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    name: r.name,
    netSales: Number(r.net),
    quantity: Number(r.quantity),
  }));
  const byCode = (a: ReportProduct, b: ReportProduct) => a.code.localeCompare(b.code);
  return {
    topProducts: all
      .filter((p) => p.netSales > 0)
      .sort((a, b) => b.netSales - a.netSales || byCode(a, b))
      .slice(0, REPORT_PRODUCT_COUNT),
    slowestProducts: [...all].sort((a, b) => a.netSales - b.netSales || byCode(a, b)).slice(0, REPORT_PRODUCT_COUNT),
  };
}

async function stockoutsStarted(ctx: MonitoringContext, stores: VisibleStore[], range: ReportRange) {
  if (stores.length === 0) return 0;
  const { start, end } = rangeInstants(range);
  const result = await ctx.db.execute<{ count: string }>(sql`
    select count(*) as count from stockouts
    where store_id in (${ids(stores)})
      and started_at >= ${start.toISOString()}::timestamptz and started_at < ${end.toISOString()}::timestamptz
  `);
  return Number(result.rows[0]?.count ?? 0);
}

async function expiringProducts(ctx: MonitoringContext, stores: VisibleStore[], now: Date): Promise<ExpiringProduct[]> {
  // Stock of a Deactivated Store is no longer pulled, so it is left out.
  const live = stores.filter((s) => s.status !== "deactivated");
  if (live.length === 0) return [];
  const today = businessDayOf(now);
  const result = await ctx.db.execute<{
    id: number;
    code: string;
    name: string;
    batches: string;
    quantity: string;
    stores: string;
    earliest: string;
  }>(sql`
    select p.id, p.code, p.name, count(*) as batches, sum(b.quantity) as quantity,
      count(distinct b.store_id) as stores, to_char(min(b.expiry_date), 'YYYY-MM-DD') as earliest
    from stock_batches b
    join products p on p.id = b.product_id
    where b.store_id in (${ids(live)}) and b.quantity > 0
      and b.expiry_date >= ${today}::date and b.expiry_date <= ${addBusinessDays(today, EXPIRING_SOON_DAYS)}::date
    group by p.id, p.code, p.name
    order by min(b.expiry_date), p.code
  `);
  return result.rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    name: r.name,
    batches: Number(r.batches),
    quantity: Number(r.quantity),
    stores: Number(r.stores),
    earliestExpiry: r.earliest,
  }));
}

async function lateInRange(ctx: MonitoringContext, stores: VisibleStore[], range: ReportRange) {
  if (stores.length === 0) return { lateStores: [], lateNow: 0 };
  const { start, end } = rangeInstants(range);
  const result = await ctx.db.execute<{ store_id: number; in_range: string; open: boolean }>(sql`
    select store_id,
      count(*) filter (where started_at < ${end.toISOString()}::timestamptz
        and (ended_at is null or ended_at > ${start.toISOString()}::timestamptz)) as in_range,
      -- Late now, and missing data from before the range's end.
      bool_or(ended_at is null and coalesce(last_success_at, started_at) < ${end.toISOString()}::timestamptz) as open
    from late_periods
    where store_id in (${ids(stores)})
    group by store_id
  `);
  const byId = new Map(stores.map((s) => [s.id, s]));
  const lateStores = result.rows
    .filter((r) => Number(r.in_range) > 0)
    .map((r) => {
      const store = byId.get(Number(r.store_id))!;
      return { storeId: store.id, code: store.code, name: store.name, regionName: store.regionName, latePeriods: Number(r.in_range) };
    })
    .sort((a, b) => b.latePeriods - a.latePeriods || a.code.localeCompare(b.code));
  return { lateStores, lateNow: result.rows.filter((r) => r.open).length };
}

/**
 * The Report for a scope already resolved against the reader's Location
 * Scope, over a validated range: used by the on-demand PDF, the print page
 * and Scheduled Report runs.
 */
export async function buildReportData(
  ctx: MonitoringContext,
  resolved: ResolvedReportScope,
  range: ReportRange,
  generated: { at: Date; by: string },
): Promise<ReportData> {
  const previous = previousRange(range);
  const { end } = rangeInstants(range);
  const sums = await salesPerStore(ctx, resolved.stores, range, previous);
  const sumOf = (stores: VisibleStore[]) =>
    stores.reduce(
      (t, s) => {
        const r = sums.get(s.id);
        return r ? { current: t.current + r.current, previous: t.previous + r.previous, member: t.member + r.member } : t;
      },
      { current: 0, previous: 0, member: 0 },
    );
  const total = sumOf(resolved.stores);
  // A Deactivated Store stays in a Report for the periods it sold in.
  const shown = resolved.stores.filter((s) => s.status !== "deactivated" || (sums.get(s.id)?.current ?? 0) !== 0 || (sums.get(s.id)?.previous ?? 0) !== 0);
  const breakdownRow = (id: number, name: string, stores: VisibleStore[]): ReportBreakdownRow => {
    const t = sumOf(stores);
    return { id, name, storeCount: stores.length, netSales: t.current, share: ratio(t.current, total.current), change: change(t.current, t.previous) };
  };
  const byNetSales = (a: ReportBreakdownRow, b: ReportBreakdownRow) => b.netSales - a.netSales || a.name.localeCompare(b.name);

  let breakdown: ReportData["breakdown"] = null;
  if (resolved.scope.kind === "all") {
    const regions = new Map<number, VisibleStore[]>();
    for (const s of shown) regions.set(s.regionId, [...(regions.get(s.regionId) ?? []), s]);
    breakdown = {
      level: "region",
      rows: [...regions.entries()].map(([id, stores]) => breakdownRow(id, stores[0].regionName, stores)).sort(byNetSales),
    };
  } else if (resolved.scope.kind === "region") {
    breakdown = { level: "store", rows: shown.map((s) => breakdownRow(s.id, s.name, [s])).sort(byNetSales) };
  }

  return {
    scope: { kind: resolved.scope.kind, label: resolved.label },
    range,
    previousRange: previous,
    generatedAt: generated.at,
    generatedBy: generated.by,
    sales: {
      netSales: total.current,
      previousNetSales: total.previous,
      change: change(total.current, total.previous),
      memberNetSales: total.member,
      memberShare: ratio(total.member, total.current),
    },
    breakdown,
    ...(await productLists(ctx, resolved.stores, range)),
    stockouts: await stockoutsStarted(ctx, resolved.stores, range),
    expiringSoon: await expiringProducts(ctx, resolved.stores, generated.at),
    members: await memberCountsAt(ctx, resolved.stores, new Date(Math.min(generated.at.getTime(), end.getTime() - 1))),
    ...(await lateInRange(ctx, resolved.stores, range)),
  };
}

/** A Report a user asks for: their scope is checked, then the range. */
export async function reportData(
  ctx: MonitoringContext,
  user: ActingUser,
  request: ReportRequest,
  now: Date,
): Promise<ReportData> {
  const resolved = await resolveReportScope(ctx, user, request.scope);
  const range = validateReportRange(request.range, now);
  return buildReportData(ctx, resolved, range, { at: now, by: user.name });
}

/** Instants of a range: from 00:00 WIB of `from` up to 00:00 WIB after `to`. */
export function rangeInstants(range: ReportRange): { start: Date; end: Date } {
  return { start: startOfBusinessDay(range.from), end: startOfBusinessDay(addBusinessDays(range.to, 1)) };
}
