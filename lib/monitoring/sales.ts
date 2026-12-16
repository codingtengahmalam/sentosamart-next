import { and, between, eq, inArray, max, sql, type SQL } from "drizzle-orm";

import {
  addBusinessDays,
  businessDayOf,
  businessDaysBetween,
  startOfBusinessDay,
  timeOfBusinessDay,
  weekdayOf,
  type BusinessDay,
} from "@/lib/business-day";
import { products, pulls, saleLines } from "@/lib/db/schema";

import type { ProductCategory } from "./catalog";
import type { ActingUser, MonitoringContext } from "./context";
import { lateDays } from "./late";
import type { StoreStatus } from "./locations";
import { NotFoundError } from "./errors";
import {
  liveStoresIn,
  listVisibleStores,
  requireVisibleRegion,
  requireVisibleStore,
  type VisibleStore,
} from "./scope";

const DAY_MS = 86_400_000;
/** The weekday baseline: this many same weekdays… */
export const BASELINE_DAYS = 4;
/** …among the same weekdays of the last 8 weeks. */
export const BASELINE_WEEKS = 8;

const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

// ---------------------------------------------------------------------------
// Periods

/** The period switches of Ringkasan and Penjualan. */
export type SalesPeriod =
  | { choice: "hari-ini" }
  | { choice: "7-hari" }
  | { choice: "30-hari" }
  | { choice: "bulan-ini" }
  | { choice: "pilih"; from: BusinessDay; to: BusinessDay };

export type SalesFilter = {
  period: SalesPeriod;
  /** The wall-clock moment the dashboard is looked at; "today" is its Business Day. */
  now: Date;
  /** Narrow to one Region or one Store of the user's scope (not-found outside it). */
  regionId?: number;
  storeId?: number;
};

export type ResolvedPeriod = {
  choice: SalesPeriod["choice"];
  from: BusinessDay;
  to: BusinessDay;
  /** Sale lines from `start` (inclusive) to `end` (exclusive). */
  start: Date;
  end: Date;
  /** The current Business Day. */
  today: BusinessDay;
  /** "rata-rata Sabtu" for today, "7 hari sebelumnya" for longer periods. */
  comparisonLabel: string;
};

/**
 * Turns a period switch into Business Days and instants. Today runs up to
 * `cutoff`: the latest sales Pull of the Stores shown when it is today
 * (data is only as fresh as the Pull), otherwise `now`.
 */
export function resolvePeriod(period: SalesPeriod, now: Date, cutoff: Date): ResolvedPeriod {
  const today = businessDayOf(now);
  let from: BusinessDay;
  let to: BusinessDay = today;
  switch (period.choice) {
    case "hari-ini":
      from = today;
      break;
    case "7-hari":
      from = addBusinessDays(today, -6);
      break;
    case "30-hari":
      from = addBusinessDays(today, -29);
      break;
    case "bulan-ini":
      from = `${today.slice(0, 8)}01`;
      break;
    case "pilih":
      from = period.from <= period.to ? period.from : period.to;
      to = period.from <= period.to ? period.to : period.from;
      if (to > today) to = today;
      if (from > to) from = to;
      // We hold 90 days; a year keeps a hand-typed URL from asking for centuries.
      if (from < addBusinessDays(today, -365)) from = addBusinessDays(today, -365);
      if (to < from) to = from;
      break;
  }
  const end = to === today ? cutoff : startOfBusinessDay(addBusinessDays(to, 1));
  const days = businessDaysBetween(from, to).length;
  return {
    choice: period.choice,
    from,
    to,
    start: startOfBusinessDay(from),
    end,
    today,
    comparisonLabel: period.choice === "hari-ini" ? `rata-rata ${WEEKDAYS[weekdayOf(today)]}` : `${days} hari sebelumnya`,
  };
}

// ---------------------------------------------------------------------------
// Figures

/** Sums behind every sales figure. */
type Totals = { netSales: number; transactions: number; memberNetSales: number; memberTransactions: number; quantity: number };

const ZERO: Totals = { netSales: 0, transactions: 0, memberNetSales: 0, memberTransactions: 0, quantity: 0 };

function add(a: Totals, b: Totals): Totals {
  return {
    netSales: a.netSales + b.netSales,
    transactions: a.transactions + b.transactions,
    memberNetSales: a.memberNetSales + b.memberNetSales,
    memberTransactions: a.memberTransactions + b.memberTransactions,
    quantity: a.quantity + b.quantity,
  };
}

function scale(t: Totals, factor: number): Totals {
  return {
    netSales: t.netSales * factor,
    transactions: t.transactions * factor,
    memberNetSales: t.memberNetSales * factor,
    memberTransactions: t.memberTransactions * factor,
    quantity: t.quantity * factor,
  };
}

export type SalesFigures = {
  netSales: number;
  /** Distinct transactions with at least one sale line (returns and voids are not transactions). */
  transactions: number;
  averagePerTransaction: number | null;
  memberAveragePerTransaction: number | null;
  nonMemberAveragePerTransaction: number | null;
  /** Member Sales ÷ Net Sales. */
  memberShare: number | null;
};

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

function figures(t: Totals): SalesFigures {
  return {
    netSales: t.netSales,
    transactions: t.transactions,
    averagePerTransaction: ratio(t.netSales, t.transactions),
    memberAveragePerTransaction: ratio(t.memberNetSales, t.memberTransactions),
    nonMemberAveragePerTransaction: ratio(t.netSales - t.memberNetSales, t.transactions - t.memberTransactions),
    memberShare: t.netSales !== 0 ? t.memberNetSales / t.netSales : null,
  };
}

/** Relative change, null without a usable baseline. */
const change = (current: number | null, baseline: number | null) =>
  current === null || baseline === null || baseline === 0 ? null : (current - baseline) / Math.abs(baseline);

export type SalesComparison = {
  label: string;
  netSales: number | null;
  transactions: number | null;
  averagePerTransaction: number | null;
  /** In share points: 0.009 = 0,9 poin. */
  memberSharePoints: number | null;
};

function compare(label: string, current: Totals, baseline: Totals): SalesComparison {
  const now = figures(current);
  const before = figures(baseline);
  return {
    label,
    netSales: change(now.netSales, before.netSales),
    transactions: change(now.transactions, before.transactions),
    averagePerTransaction: change(now.averagePerTransaction, before.averagePerTransaction),
    memberSharePoints:
      now.memberShare === null || before.memberShare === null ? null : now.memberShare - before.memberShare,
  };
}

// ---------------------------------------------------------------------------
// The scope of a read and its time windows

type Window = { storeId: number; key: "current" | "base"; start: Date; end: Date };

type Prepared = {
  stores: VisibleStore[];
  /** Today's data runs up to here. */
  cutoff: Date;
  period: ResolvedPeriod;
  current: Window[];
  /** Baseline windows; divide their sums by `divisor` for one baseline day. */
  baseline: Window[];
  divisor: number;
  /** Stores that have a baseline; comparisons cover only these. */
  comparable: Set<number>;
};

const scopeStores = (ctx: MonitoringContext, user: ActingUser, filter: SalesFilter) => liveStoresIn(ctx, user, filter);

async function latestSalesPull(ctx: MonitoringContext, storeIds: number[]): Promise<Date | null> {
  if (storeIds.length === 0) return null;
  const [row] = await ctx.db
    .select({ at: max(pulls.referenceTime) })
    .from(pulls)
    .where(and(inArray(pulls.storeId, storeIds), eq(pulls.kind, "sales"), eq(pulls.outcome, "success")));
  return row?.at ?? null;
}

export async function firstSaleDays(ctx: MonitoringContext, storeIds: number[]): Promise<Map<number, BusinessDay>> {
  if (storeIds.length === 0) return new Map();
  const rows = await ctx.db
    .select({ storeId: saleLines.storeId, first: sql<string>`min(${saleLines.businessDay})` })
    .from(saleLines)
    .where(inArray(saleLines.storeId, storeIds))
    .groupBy(saleLines.storeId);
  return new Map(rows.map((r) => [r.storeId, r.first]));
}

/**
 * The weekday baseline of one Store for `today`: the 4 most recent same
 * weekdays of the last 8 weeks for which we hold its data and that had no
 * Late Period. Null with fewer than 4 such days.
 */
export function baselineDays(
  today: BusinessDay,
  firstDay: BusinessDay | undefined,
  late: Set<BusinessDay> = new Set(),
): BusinessDay[] | null {
  if (!firstDay) return null;
  const days: BusinessDay[] = [];
  for (let week = 1; week <= BASELINE_WEEKS && days.length < BASELINE_DAYS; week++) {
    const day = addBusinessDays(today, -7 * week);
    if (day >= firstDay && !late.has(day)) days.push(day);
  }
  return days.length === BASELINE_DAYS ? days : null;
}

async function prepare(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
  options: { fullBaselineDays?: boolean } = {},
): Promise<Prepared> {
  const stores = await scopeStores(ctx, user, filter);
  const ids = stores.map((s) => s.id);
  const today = businessDayOf(filter.now);
  const lastPull = await latestSalesPull(ctx, ids);
  const cutoff = lastPull && businessDayOf(lastPull) === today ? lastPull : filter.now;
  const period = resolvePeriod(filter.period, filter.now, cutoff);
  const current = stores.map((s) => ({ storeId: s.id, key: "current" as const, start: period.start, end: period.end }));

  if (period.choice === "hari-ini") {
    const [firstDays, late] = await Promise.all([
      firstSaleDays(ctx, ids),
      lateDays(ctx, ids, { from: addBusinessDays(today, -7 * BASELINE_WEEKS), to: addBusinessDays(today, -1) }),
    ]);
    const sinceMidnight = timeOfBusinessDay(cutoff);
    const baseline: Window[] = [];
    const comparable = new Set<number>();
    for (const store of stores) {
      const days = baselineDays(today, firstDays.get(store.id), late.get(store.id));
      if (!days) continue;
      comparable.add(store.id);
      for (const day of days) {
        const start = startOfBusinessDay(day);
        const end = new Date(start.getTime() + (options.fullBaselineDays ? DAY_MS : sinceMidnight));
        baseline.push({ storeId: store.id, key: "base", start, end });
      }
    }
    return { stores, cutoff, period, current, baseline, divisor: BASELINE_DAYS, comparable };
  }

  const length = period.end.getTime() - period.start.getTime();
  const span = businessDaysBetween(period.from, period.to).length * DAY_MS;
  const baseline = stores.map((s) => ({
    storeId: s.id,
    key: "base" as const,
    start: new Date(period.start.getTime() - span),
    end: new Date(period.start.getTime() - span + length),
  }));
  return { stores, cutoff, period, current, baseline, divisor: 1, comparable: new Set(ids) };
}

// ---------------------------------------------------------------------------
// The one aggregation every read uses

type Dimension = "total" | "hour" | "category" | "product" | "day";

type AggregateRow = Totals & { key: "current" | "base"; storeId: number; group: string };

const GROUP: Record<Dimension, SQL> = {
  total: sql`''`,
  hour: sql`extract(hour from l.sold_at at time zone 'Asia/Jakarta')::int::text`,
  category: sql`p.category::text`,
  product: sql`l.product_id::text`,
  day: sql`l.business_day::text`,
};

async function aggregate(ctx: MonitoringContext, windows: Window[], dimension: Dimension): Promise<AggregateRow[]> {
  if (windows.length === 0) return [];
  const values = sql.join(
    windows.map(
      (w) => sql`(${w.storeId}::int, ${w.key}::text, ${w.start.toISOString()}::timestamptz, ${w.end.toISOString()}::timestamptz)`,
    ),
    sql`, `,
  );
  const result = await ctx.db.execute<{
    store_id: number;
    k: "current" | "base";
    g: string;
    net: string;
    tx: string;
    member_net: string;
    member_tx: string;
    qty: string;
  }>(sql`
    with w(store_id, k, start_at, end_at) as (values ${values})
    select w.store_id, w.k, ${GROUP[dimension]} as g,
      coalesce(sum(l.net_amount), 0) as net,
      count(distinct l.transaction_no) filter (where l.type = 'sale') as tx,
      coalesce(sum(l.net_amount) filter (where l.member_card_no is not null), 0) as member_net,
      count(distinct l.transaction_no) filter (where l.type = 'sale' and l.member_card_no is not null) as member_tx,
      coalesce(sum(l.quantity), 0) as qty
    from w
    join sale_lines l on l.store_id = w.store_id and l.sold_at >= w.start_at and l.sold_at < w.end_at
    ${dimension === "category" ? sql`join products p on p.id = l.product_id` : sql``}
    group by w.store_id, w.k, g
  `);
  return result.rows.map((r) => ({
    key: r.k,
    storeId: Number(r.store_id),
    group: r.g,
    netSales: Number(r.net),
    transactions: Number(r.tx),
    memberNetSales: Number(r.member_net),
    memberTransactions: Number(r.member_tx),
    quantity: Number(r.qty),
  }));
}

/** Current and baseline sums per group; the comparable current covers only Stores with a baseline. */
async function grouped(ctx: MonitoringContext, prepared: Prepared, dimension: Dimension, baselineWindows = prepared.baseline) {
  const rows = await aggregate(ctx, [...prepared.current, ...baselineWindows], dimension);
  const groups = new Map<string, { current: Totals; comparable: Totals; baseline: Totals; byStore: Map<number, Totals> }>();
  for (const row of rows) {
    let entry = groups.get(row.group);
    if (!entry) {
      entry = { current: ZERO, comparable: ZERO, baseline: ZERO, byStore: new Map() };
      groups.set(row.group, entry);
    }
    if (row.key === "current") {
      entry.current = add(entry.current, row);
      entry.byStore.set(row.storeId, add(entry.byStore.get(row.storeId) ?? ZERO, row));
      if (prepared.comparable.has(row.storeId)) entry.comparable = add(entry.comparable, row);
    } else {
      entry.baseline = add(entry.baseline, scale(row, 1 / prepared.divisor));
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Reads

export type SalesScopeSummary = {
  period: ResolvedPeriod;
  /** Stores shown (connected and Not Connected, never Deactivated). */
  storeCount: number;
  connectedStoreCount: number;
  regionCount: number;
  figures: SalesFigures;
  /** Null when no Store has a baseline (e.g. fewer than 4 same weekdays of data). */
  comparison: SalesComparison | null;
  /** The last 7 Business Days up to today, for the spark bars. */
  daily: { businessDay: BusinessDay; figures: SalesFigures }[];
};

/** KPI figures for the user's scope (or one Region or Store of it) over a period. */
export async function salesSummary(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
): Promise<SalesScopeSummary> {
  const prepared = await prepare(ctx, user, filter);
  const total = (await grouped(ctx, prepared, "total")).get("");
  const sparkFrom = addBusinessDays(prepared.period.today, -6);
  const sparkWindows = prepared.stores.map((s) => ({
    storeId: s.id,
    key: "current" as const,
    start: startOfBusinessDay(sparkFrom),
    end: prepared.cutoff,
  }));
  const byDay = new Map<string, Totals>();
  for (const row of await aggregate(ctx, sparkWindows, "day")) byDay.set(row.group, add(byDay.get(row.group) ?? ZERO, row));

  return {
    period: prepared.period,
    storeCount: prepared.stores.length,
    connectedStoreCount: prepared.stores.filter((s) => s.status === "connected").length,
    regionCount: new Set(prepared.stores.map((s) => s.regionId)).size,
    figures: figures(total?.current ?? ZERO),
    comparison:
      prepared.comparable.size === 0
        ? null
        : compare(prepared.period.comparisonLabel, total?.comparable ?? ZERO, total?.baseline ?? ZERO),
    daily: businessDaysBetween(sparkFrom, prepared.period.today).map((businessDay) => ({
      businessDay,
      figures: figures(byDay.get(businessDay) ?? ZERO),
    })),
  };
}

export type HourlySales = { hour: number; netSales: number; average: number | null };

/**
 * Net Sales per WIB hour. For today, `average` is the same hour on the
 * baseline weekdays (whole days, so the rest of today has a marker too).
 */
export async function salesByHour(ctx: MonitoringContext, user: ActingUser, filter: SalesFilter): Promise<HourlySales[]> {
  const prepared = await prepare(ctx, user, filter, { fullBaselineDays: true });
  const isToday = prepared.period.choice === "hari-ini";
  const groups = await grouped(ctx, prepared, "hour", isToday ? prepared.baseline : []);
  return Array.from({ length: 24 }, (_, hour) => {
    const entry = groups.get(String(hour));
    return {
      hour,
      netSales: entry?.current.netSales ?? 0,
      average: isToday && prepared.comparable.size > 0 ? (entry?.baseline.netSales ?? 0) : null,
    };
  });
}

export type CategorySales = { category: ProductCategory; netSales: number; share: number };

/** Net Sales per product category, largest first, with each one's share of the total. */
export async function salesByCategory(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
): Promise<CategorySales[]> {
  const prepared = await prepare(ctx, user, filter);
  const groups = await grouped(ctx, prepared, "category", []);
  const total = [...groups.values()].reduce((sum, g) => sum + g.current.netSales, 0);
  return [...groups.entries()]
    .map(([category, g]) => ({
      category: category as ProductCategory,
      netSales: g.current.netSales,
      share: total !== 0 ? g.current.netSales / total : 0,
    }))
    .sort((a, b) => b.netSales - a.netSales);
}

/** One row of a sales table: a Region, a Store or a product. */
export type SalesRow = SalesFigures & {
  /** Baseline Net Sales (the marker on bar lists); null without a baseline. */
  baselineNetSales: number | null;
  /** Change of Net Sales against the baseline. */
  change: number | null;
};

function row(current: Totals, comparable: Totals, baseline: Totals, hasBaseline: boolean): SalesRow {
  return {
    ...figures(current),
    baselineNetSales: hasBaseline ? baseline.netSales : null,
    change: hasBaseline ? change(comparable.netSales, baseline.netSales) : null,
  };
}

export type StoreSalesRow = SalesRow & {
  id: number;
  code: string;
  name: string;
  regionId: number;
  regionName: string;
  /** A Not Connected Store has no data yet ("Toko baru"). */
  status: StoreStatus;
};

/** Every Store of the scope (or of one Region of it), by Net Sales, largest first. */
export async function salesByStore(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
): Promise<StoreSalesRow[]> {
  const prepared = await prepare(ctx, user, filter);
  const rows = await aggregate(ctx, [...prepared.current, ...prepared.baseline], "total");
  return prepared.stores
    .map((store) => {
      const mine = rows.filter((r) => r.storeId === store.id);
      const current = mine.filter((r) => r.key === "current").reduce(add, ZERO);
      const baseline = scale(mine.filter((r) => r.key === "base").reduce(add, ZERO), 1 / prepared.divisor);
      const hasBaseline = prepared.comparable.has(store.id) && store.status === "connected";
      return {
        id: store.id,
        code: store.code,
        name: store.name,
        regionId: store.regionId,
        regionName: store.regionName,
        status: store.status,
        ...row(current, current, baseline, hasBaseline),
      };
    })
    .sort((a, b) => b.netSales - a.netSales || a.code.localeCompare(b.code));
}

export type RegionSalesRow = SalesRow & {
  id: number;
  name: string;
  storeCount: number;
  connectedStoreCount: number;
  /** Net Sales per connected Store. */
  netSalesPerStore: number | null;
};

/** Every Region of the scope, by Net Sales, largest first. */
export async function salesByRegion(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
): Promise<RegionSalesRow[]> {
  const prepared = await prepare(ctx, user, filter);
  const rows = await aggregate(ctx, [...prepared.current, ...prepared.baseline], "total");
  const regionIds = [...new Set(prepared.stores.map((s) => s.regionId))];
  return regionIds
    .map((regionId) => {
      const stores = prepared.stores.filter((s) => s.regionId === regionId);
      const ids = new Set(stores.map((s) => s.id));
      const mine = rows.filter((r) => ids.has(r.storeId));
      const current = mine.filter((r) => r.key === "current").reduce(add, ZERO);
      const comparable = mine
        .filter((r) => r.key === "current" && prepared.comparable.has(r.storeId))
        .reduce(add, ZERO);
      const baseline = scale(mine.filter((r) => r.key === "base").reduce(add, ZERO), 1 / prepared.divisor);
      const connected = stores.filter((s) => s.status === "connected").length;
      const hasBaseline = stores.some((s) => prepared.comparable.has(s.id));
      return {
        id: regionId,
        name: stores[0].regionName,
        storeCount: stores.length,
        connectedStoreCount: connected,
        netSalesPerStore: connected > 0 ? current.netSales / connected : null,
        ...row(current, comparable, baseline, hasBaseline),
      };
    })
    .sort((a, b) => b.netSales - a.netSales || a.name.localeCompare(b.name));
}

export type ProductSalesRow = SalesRow & {
  id: number;
  code: string;
  name: string;
  category: ProductCategory;
  quantity: number;
};

/** Products sold in the scope (or one Region or Store of it), by Net Sales, largest first. */
export async function salesByProduct(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: SalesFilter,
  options: { limit?: number } = {},
): Promise<ProductSalesRow[]> {
  const prepared = await prepare(ctx, user, filter);
  const groups = await grouped(ctx, prepared, "product");
  const ids = [...groups.keys()].map(Number);
  if (ids.length === 0) return [];
  const catalog = await ctx.db
    .select({ id: products.id, code: products.code, name: products.name, category: products.category })
    .from(products)
    .where(inArray(products.id, ids));
  const hasBaseline = prepared.comparable.size > 0;
  const rows = catalog
    .map((product) => {
      const g = groups.get(String(product.id))!;
      return { ...product, quantity: g.current.quantity, ...row(g.current, g.comparable, g.baseline, hasBaseline) };
    })
    .filter((p) => p.netSales !== 0 || p.quantity !== 0)
    .sort((a, b) => b.netSales - a.netSales || a.code.localeCompare(b.code));
  return options.limit ? rows.slice(0, options.limit) : rows;
}

/** Net Sales of one Store per Business Day, every day of the range (0 when nothing was sold). */
export async function dailyNetSales(
  ctx: MonitoringContext,
  user: ActingUser,
  storeId: number,
  range: { from: BusinessDay; to: BusinessDay },
): Promise<{ businessDay: BusinessDay; netSales: number }[]> {
  await requireVisibleStore(ctx, user, storeId);
  const rows = await ctx.db
    .select({
      businessDay: saleLines.businessDay,
      netSales: sql<string>`sum(${saleLines.netAmount})`.mapWith(Number),
    })
    .from(saleLines)
    .where(and(eq(saleLines.storeId, storeId), between(saleLines.businessDay, range.from, range.to)))
    .groupBy(saleLines.businessDay);
  const byDay = new Map(rows.map((r) => [r.businessDay, r.netSales]));
  return businessDaysBetween(range.from, range.to).map((businessDay) => ({
    businessDay,
    netSales: byDay.get(businessDay) ?? 0,
  }));
}

/** The first Business Day of sales data in the scope: the start of "Pilih tanggal". */
export async function firstSalesDay(ctx: MonitoringContext, user: ActingUser): Promise<BusinessDay | null> {
  const stores = await listVisibleStores(ctx, user, { statuses: ["connected", "not_connected"] });
  const days = [...(await firstSaleDays(ctx, stores.map((s) => s.id))).values()].sort();
  return days[0] ?? null;
}

/** Where the Penjualan drill-down stands: all Regions, one Region's Stores, or one Store's products. */
export type SalesLevel =
  | { kind: "regions" }
  | { kind: "stores"; region: { id: number; name: string } }
  | { kind: "products"; region: { id: number; name: string }; store: { id: number; name: string } };

/**
 * The drill-down level for an asked Region or Store, resolved against the
 * user's scope, which also sets the starting level: a Regional Manager starts
 * at their Region's Stores, a Store Manager at their Store's products. A
 * Region or Store outside the scope, a Deactivated Store, or a Store outside
 * the asked Region is not found; a Store Manager may not ask for a Region.
 */
export async function resolveSalesLevel(
  ctx: MonitoringContext,
  user: ActingUser,
  asked: { regionId?: number; storeId?: number },
): Promise<SalesLevel> {
  const scope = user.scope;
  const storeId = asked.storeId ?? (scope.kind === "store" ? scope.storeId : undefined);
  const regionId = asked.regionId ?? (scope.kind === "region" ? scope.regionId : undefined);
  const region = asked.regionId !== undefined ? await requireVisibleRegion(ctx, user, asked.regionId) : undefined;
  if (storeId !== undefined) {
    const store = await requireVisibleStore(ctx, user, storeId);
    if (store.status === "deactivated" || (region && region.id !== store.regionId)) throw new NotFoundError();
    return { kind: "products", region: { id: store.regionId, name: store.regionName }, store };
  }
  if (regionId !== undefined) return { kind: "stores", region: region ?? (await requireVisibleRegion(ctx, user, regionId)) };
  return { kind: "regions" };
}
