import { and, asc, desc, eq, gte, inArray, isNull, lte, max, min, sql } from "drizzle-orm";

import { addBusinessDays, businessDayOf, type BusinessDay } from "@/lib/business-day";
import {
  alertRecipients,
  alerts,
  carriedProducts,
  products,
  pulls,
  stockBatches,
  stockouts,
} from "@/lib/db/schema";

import type { ProductCategory } from "./catalog";
import type { ActingUser, MonitoringContext } from "./context";
import { liveStoresIn, requireVisibleStore, type LocationFilter, type VisibleStore } from "./scope";
import { unitsSold } from "./units-sold";

/** Glossary: Expiring Soon. A Batch whose expiry date falls within the next 7 days. */
export const EXPIRING_SOON_DAYS = 7;
/** A Store's stock counts as current when its last stock Pull is this close to the latest one. */
const CURRENT_WITHIN_MS = 2 * 3_600_000;
/** "Kejadian stockout per bulan" shows at most this many months. */
const MONTHS_SHOWN = 6;

export type StockFilter = LocationFilter & {
  /** The moment the page is looked at; its Business Day is "today". */
  now: Date;
};

async function lastStockPulls(ctx: MonitoringContext, storeIds: number[]): Promise<Map<number, Date>> {
  if (storeIds.length === 0) return new Map();
  const rows = await ctx.db
    .select({ storeId: pulls.storeId, at: max(pulls.referenceTime) })
    .from(pulls)
    .where(and(inArray(pulls.storeId, storeIds), eq(pulls.kind, "stock"), eq(pulls.outcome, "success")))
    .groupBy(pulls.storeId);
  return new Map(rows.filter((r) => r.at !== null).map((r) => [r.storeId, r.at as Date]));
}

const monthOf = (instant: Date) => businessDayOf(instant).slice(0, 7);

function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export type StockOverview = {
  /** Live Stores in the filter. */
  storeCount: number;
  /** Stores with a stock Pull. */
  pulledStoreCount: number;
  /** Stores whose last stock Pull is within 2 hours of the latest one. */
  currentStoreCount: number;
  latestStockPullAt: Date | null;
  /** The oldest last stock Pull among the Stores that are not current. */
  oldestNotCurrentStockPullAt: Date | null;
  outOfStock: { products: number; stores: number };
  expiringSoon: { batches: number; units: number; stores: number };
  stockouts: { month: string; count: number; previousMonthCount: number };
};

/** The KPI cards of the Stok page. */
export async function stockOverview(ctx: MonitoringContext, user: ActingUser, filter: StockFilter): Promise<StockOverview> {
  const live = await liveStoresIn(ctx, user, filter);
  const ids = live.map((s) => s.id);
  const lastPulls = await lastStockPulls(ctx, ids);
  const times = [...lastPulls.values()].map((d) => d.getTime());
  const latest = times.length > 0 ? Math.max(...times) : null;
  const notCurrent = times.filter((t) => latest !== null && latest - t > CURRENT_WITHIN_MS);
  const [open, expiring] = await Promise.all([
    openStockouts(ctx, ids),
    expiringBatches(ctx, ids, businessDayOf(filter.now)),
  ]);
  const month = monthOf(filter.now);
  const counts = await stockoutsByStoreAndMonth(ctx, ids, previousMonth(month));
  const inMonth = (m: string) => counts.filter((c) => c.month === m).reduce((sum, c) => sum + c.count, 0);
  return {
    storeCount: live.length,
    pulledStoreCount: lastPulls.size,
    currentStoreCount: lastPulls.size - notCurrent.length,
    latestStockPullAt: latest === null ? null : new Date(latest),
    oldestNotCurrentStockPullAt: notCurrent.length > 0 ? new Date(Math.min(...notCurrent)) : null,
    outOfStock: { products: open.length, stores: new Set(open.map((o) => o.storeId)).size },
    expiringSoon: {
      batches: expiring.length,
      units: expiring.reduce((sum, b) => sum + b.quantity, 0),
      stores: new Set(expiring.map((b) => b.storeId)).size,
    },
    stockouts: { month, count: inMonth(month), previousMonthCount: inMonth(previousMonth(month)) },
  };
}

async function openStockouts(ctx: MonitoringContext, storeIds: number[]) {
  if (storeIds.length === 0) return [];
  return ctx.db
    .select({
      id: stockouts.id,
      storeId: stockouts.storeId,
      productId: stockouts.productId,
      startedAt: stockouts.startedAt,
    })
    .from(stockouts)
    .where(and(inArray(stockouts.storeId, storeIds), isNull(stockouts.endedAt)))
    .orderBy(desc(stockouts.startedAt), asc(stockouts.id));
}

/** How the Stockout Alert went: emailed, failed for someone, recorded with nobody to email, or not raised. */
export type AlertDelivery =
  | { status: "sent"; raisedAt: Date; recipients: number }
  | { status: "failed"; raisedAt: Date; recipients: number; failed: number }
  | { status: "no_recipients"; raisedAt: Date }
  | { status: "none" };

export type OutOfStockRow = {
  stockoutId: number;
  storeId: number;
  storeCode: string;
  storeName: string;
  regionName: string;
  productId: number;
  productCode: string;
  productName: string;
  category: ProductCategory;
  /** When the Stockout started (the stock Pull that first saw zero). */
  since: Date;
  /** The Store's last successful stock Pull. */
  stockUpdatedAt: Date | null;
  alert: AlertDelivery;
  /** Units sold on an average same weekday (Store Manager view); null with less history. */
  weekdayAverage: number | null;
};

/** Products Out of Stock now (open Stockouts), most recent first. */
export async function listOutOfStock(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: StockFilter,
  options: { limit?: number } = {},
): Promise<OutOfStockRow[]> {
  const live = await liveStoresIn(ctx, user, filter);
  const byId = new Map(live.map((s) => [s.id, s]));
  const open = await openStockouts(ctx, [...byId.keys()]);
  const shown = options.limit ? open.slice(0, options.limit) : open;
  if (shown.length === 0) return [];

  const [catalog, lastPulls, alertRows, deliveries] = await Promise.all([
    ctx.db
      .select({ id: products.id, code: products.code, name: products.name, category: products.category })
      .from(products)
      .where(
        inArray(
          products.id,
          shown.map((o) => o.productId),
        ),
      ),
    lastStockPulls(ctx, [...new Set(shown.map((o) => o.storeId))]),
    ctx.db
      .select({ id: alerts.id, stockoutId: alerts.stockoutId, raisedAt: alerts.raisedAt })
      .from(alerts)
      .where(
        inArray(
          alerts.stockoutId,
          shown.map((o) => o.id),
        ),
      ),
    ctx.db
      .select({ alertId: alertRecipients.alertId, outcome: alertRecipients.outcome })
      .from(alertRecipients)
      .innerJoin(alerts, eq(alerts.id, alertRecipients.alertId))
      .where(
        inArray(
          alerts.stockoutId,
          shown.map((o) => o.id),
        ),
      ),
  ]);
  const productById = new Map(catalog.map((p) => [p.id, p]));
  const averages = new Map<string, number | null>();
  for (const storeId of new Set(shown.map((o) => o.storeId))) {
    const ids = shown.filter((o) => o.storeId === storeId).map((o) => o.productId);
    for (const [productId, sold] of await unitsSold(ctx, storeId, ids, filter.now)) {
      averages.set(`${storeId}|${productId}`, sold.weekdayAverage);
    }
  }

  return shown.map((o) => {
    const store = byId.get(o.storeId) as VisibleStore;
    const product = productById.get(o.productId)!;
    const alert = alertRows.find((a) => a.stockoutId === o.id);
    let delivery: AlertDelivery = { status: "none" };
    if (alert) {
      const mine = deliveries.filter((d) => d.alertId === alert.id);
      const failed = mine.filter((d) => d.outcome === "failed").length;
      delivery =
        mine.length === 0
          ? { status: "no_recipients", raisedAt: alert.raisedAt }
          : failed > 0
            ? { status: "failed", raisedAt: alert.raisedAt, recipients: mine.length, failed }
            : { status: "sent", raisedAt: alert.raisedAt, recipients: mine.length };
    }
    return {
      stockoutId: o.id,
      storeId: o.storeId,
      storeCode: store.code,
      storeName: store.name,
      regionName: store.regionName,
      productId: o.productId,
      productCode: product.code,
      productName: product.name,
      category: product.category,
      since: o.startedAt,
      stockUpdatedAt: lastPulls.get(o.storeId) ?? null,
      alert: delivery,
      weekdayAverage: averages.get(`${o.storeId}|${o.productId}`) ?? null,
    };
  });
}

async function expiringBatches(ctx: MonitoringContext, storeIds: number[], today: BusinessDay) {
  if (storeIds.length === 0) return [];
  return ctx.db
    .select({
      storeId: stockBatches.storeId,
      productId: stockBatches.productId,
      batchNo: stockBatches.batchNo,
      quantity: stockBatches.quantity,
      expiryDate: stockBatches.expiryDate,
    })
    .from(stockBatches)
    .where(
      and(
        inArray(stockBatches.storeId, storeIds),
        gte(stockBatches.expiryDate, today),
        lte(stockBatches.expiryDate, addBusinessDays(today, EXPIRING_SOON_DAYS)),
        sql`${stockBatches.quantity} > 0`,
      ),
    )
    .orderBy(asc(stockBatches.expiryDate), asc(stockBatches.storeId), asc(stockBatches.batchNo));
}

export type ExpiringBatchRow = {
  storeId: number;
  storeName: string;
  regionName: string;
  productId: number;
  productCode: string;
  productName: string;
  batchNo: string;
  quantity: number;
  expiryDate: BusinessDay;
  /** Days from today to the expiry date (0 = expires today). */
  daysLeft: number;
};

/** Glossary: Expiring Soon. Batches in stock that expire within 7 days of today, soonest first. */
export async function listExpiringSoon(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: StockFilter,
): Promise<ExpiringBatchRow[]> {
  const live = await liveStoresIn(ctx, user, filter);
  const byId = new Map(live.map((s) => [s.id, s]));
  const today = businessDayOf(filter.now);
  const batches = await expiringBatches(ctx, [...byId.keys()], today);
  if (batches.length === 0) return [];
  const catalog = await ctx.db
    .select({ id: products.id, code: products.code, name: products.name })
    .from(products)
    .where(
      inArray(
        products.id,
        batches.map((b) => b.productId),
      ),
    );
  const productById = new Map(catalog.map((p) => [p.id, p]));
  const dayMs = 86_400_000;
  return batches.map((b) => {
    const store = byId.get(b.storeId)!;
    const product = productById.get(b.productId)!;
    return {
      storeId: b.storeId,
      storeName: store.name,
      regionName: store.regionName,
      productId: b.productId,
      productCode: product.code,
      productName: product.name,
      batchNo: b.batchNo,
      quantity: b.quantity,
      expiryDate: b.expiryDate,
      daysLeft: Math.round((Date.parse(b.expiryDate) - Date.parse(today)) / dayMs),
    };
  });
}

async function stockoutsByStoreAndMonth(ctx: MonitoringContext, storeIds: number[], fromMonth: string) {
  if (storeIds.length === 0) return [];
  // Counted in the WIB month each Stockout starts.
  const month = sql<string>`to_char(${stockouts.startedAt} at time zone 'Asia/Jakarta', 'YYYY-MM')`;
  return ctx.db
    .select({ storeId: stockouts.storeId, month, count: sql<string>`count(*)`.mapWith(Number) })
    .from(stockouts)
    .where(and(inArray(stockouts.storeId, storeIds), sql`${month} >= ${fromMonth}`))
    .groupBy(stockouts.storeId, month);
}

export type StockoutsPerMonth = {
  /** `YYYY-MM`, oldest first, up to the current month. */
  months: string[];
  regions: { id: number; name: string; counts: number[]; total: number }[];
  stores: { id: number; code: string; name: string; regionName: string; counts: number[]; total: number }[];
};

/**
 * Stockouts per Region and per Store per month, counted in the month each
 * starts, for the months we have stock data (at most the last 6).
 */
export async function stockoutsPerMonth(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: StockFilter,
): Promise<StockoutsPerMonth> {
  const live = await liveStoresIn(ctx, user, filter);
  const ids = live.map((s) => s.id);
  const current = monthOf(filter.now);
  let first = current;
  if (ids.length > 0) {
    const [row] = await ctx.db
      .select({ at: min(pulls.referenceTime) })
      .from(pulls)
      .where(and(inArray(pulls.storeId, ids), eq(pulls.kind, "stock"), eq(pulls.outcome, "success")));
    if (row?.at && monthOf(row.at) < current) first = monthOf(row.at);
  }
  const months = [current];
  while (months.length < MONTHS_SHOWN && months[0] > first) months.unshift(previousMonth(months[0]));
  const counts = await stockoutsByStoreAndMonth(ctx, ids, months[0]);
  const countsOf = (storeIds: number[]) =>
    months.map((m) =>
      counts.filter((c) => c.month === m && storeIds.includes(c.storeId)).reduce((sum, c) => sum + c.count, 0),
    );
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  const regionIds = [...new Set(live.map((s) => s.regionId))];
  return {
    months,
    regions: regionIds
      .map((id) => {
        const regionStores = live.filter((s) => s.regionId === id);
        const c = countsOf(regionStores.map((s) => s.id));
        return { id, name: regionStores[0].regionName, counts: c, total: sum(c) };
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    stores: live
      .map((s) => {
        const c = countsOf([s.id]);
        return { id: s.id, code: s.code, name: s.name, regionName: s.regionName, counts: c, total: sum(c) };
      })
      .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code)),
  };
}

export type StockLevelRow = {
  productId: number;
  productCode: string;
  productName: string;
  category: ProductCategory;
  quantity: number;
  batchCount: number;
  nearestExpiry: BusinessDay | null;
  outOfStock: boolean;
};

export type StoreStockLevels = {
  store: { id: number; code: string; name: string; regionName: string };
  lastStockPullAt: Date | null;
  /** Every Carried Product of the Store, Out of Stock first, then by name. */
  rows: StockLevelRow[];
};

/** Current stock per product of one Store, with its last stock Pull time (user story 38). */
export async function stockLevels(ctx: MonitoringContext, user: ActingUser, storeId: number): Promise<StoreStockLevels> {
  const store = await requireVisibleStore(ctx, user, storeId);
  const [lastPulls, carried, batches, open] = await Promise.all([
    lastStockPulls(ctx, [store.id]),
    ctx.db
      .select({ id: products.id, code: products.code, name: products.name, category: products.category })
      .from(carriedProducts)
      .innerJoin(products, eq(products.id, carriedProducts.productId))
      .where(eq(carriedProducts.storeId, store.id)),
    ctx.db
      .select({
        productId: stockBatches.productId,
        quantity: sql<string>`sum(${stockBatches.quantity})`.mapWith(Number),
        batchCount: sql<string>`count(*)`.mapWith(Number),
        nearestExpiry: min(stockBatches.expiryDate),
      })
      .from(stockBatches)
      .where(eq(stockBatches.storeId, store.id))
      .groupBy(stockBatches.productId),
    openStockouts(ctx, [store.id]),
  ]);
  const byProduct = new Map(batches.map((b) => [b.productId, b]));
  const outOfStock = new Set(open.map((o) => o.productId));
  const rows = carried
    .map((p) => {
      const b = byProduct.get(p.id);
      return {
        productId: p.id,
        productCode: p.code,
        productName: p.name,
        category: p.category,
        quantity: b?.quantity ?? 0,
        batchCount: b?.batchCount ?? 0,
        nearestExpiry: b?.nearestExpiry ?? null,
        outOfStock: outOfStock.has(p.id),
      };
    })
    .sort((a, b) => Number(b.outOfStock) - Number(a.outOfStock) || a.productName.localeCompare(b.productName));
  return {
    store: { id: store.id, code: store.code, name: store.name, regionName: store.regionName },
    lastStockPullAt: lastPulls.get(store.id) ?? null,
    rows,
  };
}

/** Products Out of Stock in the user's scope: the sidebar badge of Stok. */
export async function countOutOfStock(ctx: MonitoringContext, user: ActingUser): Promise<number> {
  const live = await liveStoresIn(ctx, user, {});
  if (live.length === 0) return 0;
  const [row] = await ctx.db
    .select({ count: sql<string>`count(*)`.mapWith(Number) })
    .from(stockouts)
    .where(
      and(
        inArray(
          stockouts.storeId,
          live.map((s) => s.id),
        ),
        isNull(stockouts.endedAt),
      ),
    );
  return row?.count ?? 0;
}

/** The Carried Products of every live Store in the user's scope (for the control page's scenarios). */
export async function listCarriedProducts(
  ctx: MonitoringContext,
  user: ActingUser,
): Promise<{ storeId: number; productCode: string; productName: string }[]> {
  const live = await liveStoresIn(ctx, user, {});
  if (live.length === 0) return [];
  return ctx.db
    .select({ storeId: carriedProducts.storeId, productCode: products.code, productName: products.name })
    .from(carriedProducts)
    .innerJoin(products, eq(products.id, carriedProducts.productId))
    .where(
      inArray(
        carriedProducts.storeId,
        live.map((s) => s.id),
      ),
    )
    .orderBy(asc(products.name));
}
