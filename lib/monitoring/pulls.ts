import { and, asc, desc, eq, inArray, isNull, max, ne, sql } from "drizzle-orm";

import {
  addBusinessDays,
  businessDayOf,
  businessDaysBetween,
  startOfBusinessDay,
  type BusinessDay,
} from "@/lib/business-day";
import {
  carriedProducts,
  members,
  products,
  pulls,
  saleLines,
  stockBatches,
  stockObservations,
  stockouts,
  stores,
} from "@/lib/db/schema";
import { StoreSystemError, type Member, type SaleLine, type StockBatch } from "@/lib/store-system/contract";

import { recordAlert } from "./alerts";
import { closeLatePeriodIfCaughtUp } from "./late";
import { checkSalesDrop } from "./sales-drop";

import type { ActingUser, MonitoringContext, ReferenceTime } from "./context";
import { NotFoundError } from "./errors";
import type { StoreStatus } from "./locations";
import { listVisibleStores, storeScopeCondition } from "./scope";
import { sendStockoutAlert } from "./stock-alerts";

/** A Store's first successful sales Pull brings in this many days of history. */
export const HISTORY_DAYS = 90;
/** Later Pulls re-read the last hour, so a line the Store System recorded late is not missed. */
const OVERLAP_MS = 3_600_000;
/** History is fetched a week at a time, so progress can be shown. */
const CHUNK_MS = 7 * 86_400_000;
const INSERT_BATCH = 1_000;

export type PullKind = "sales" | "stock" | "members";

export type PullTarget = { storeId: number } | { allStores: true };

export type StorePullResult = {
  storeId: number;
  storeCode: string;
  storeName: string;
  /** `skipped`: a Deactivated Store, which is never pulled. */
  outcome: "success" | "failed" | "skipped";
  /** Records received from the Store System. */
  recordCount: number;
  error: string | null;
  /** The Store had no successful Pull of this kind before. */
  firstPull: boolean;
  /** This Pull turned a Not Connected Store into a connected one. */
  becameConnected: boolean;
  /** Stock Pulls: Stockouts this Pull opened. */
  stockoutsOpened?: number;
};

export type PullProgress =
  | { phase: "start"; storeCode: string; storeName: string; index: number; total: number }
  | { phase: "history"; storeCode: string; daysDone: number; daysTotal: number }
  | { phase: "done"; index: number; total: number; result: StorePullResult };

export type PullOptions = { onProgress?: (event: PullProgress) => void };

type PulledStore = {
  id: number;
  code: string;
  name: string;
  status: StoreStatus;
  storeSystemUrl: string;
  accessToken: string;
};

/** The Stores a Pull covers, by code: one Store, or every Store that is not Deactivated. */
async function storesToPull({ db }: MonitoringContext, target: PullTarget): Promise<PulledStore[]> {
  const columns = {
    id: stores.id,
    code: stores.code,
    name: stores.name,
    status: stores.status,
    storeSystemUrl: stores.storeSystemUrl,
    accessToken: stores.accessToken,
  };
  if ("storeId" in target) {
    const found = await db.select(columns).from(stores).where(eq(stores.id, target.storeId));
    if (found.length === 0) throw new NotFoundError();
    return found;
  }
  return db.select(columns).from(stores).where(ne(stores.status, "deactivated")).orderBy(asc(stores.code));
}

async function lastSuccessfulPull(
  { db }: MonitoringContext,
  storeId: number,
  kind: PullKind,
): Promise<Date | null> {
  const [row] = await db
    .select({ at: max(pulls.referenceTime) })
    .from(pulls)
    .where(and(eq(pulls.storeId, storeId), eq(pulls.kind, kind), eq(pulls.outcome, "success")));
  return row?.at ?? null;
}

/**
 * Records a successful Pull; the first one turns a Not Connected Store into a
 * connected Store, which locks its Region.
 */
async function recordSuccess(
  { db }: MonitoringContext,
  store: PulledStore,
  kind: PullKind,
  referenceTime: ReferenceTime,
  recordCount: number,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.insert(pulls).values({ storeId: store.id, kind, referenceTime, outcome: "success", recordCount });
    const connected = await tx
      .update(stores)
      .set({ status: "connected", connectedAt: referenceTime })
      .where(and(eq(stores.id, store.id), eq(stores.status, "not_connected")))
      .returning({ id: stores.id });
    return connected.length > 0;
  });
}

async function recordFailure(
  { db }: MonitoringContext,
  store: PulledStore,
  kind: PullKind,
  referenceTime: ReferenceTime,
  error: unknown,
  recordCount: number,
): Promise<string> {
  const message =
    error instanceof StoreSystemError
      ? error.message
      : `Tarikan gagal: ${error instanceof Error ? error.message : String(error)}`;
  await db.insert(pulls).values({ storeId: store.id, kind, referenceTime, outcome: "failed", error: message, recordCount });
  return message;
}

function isSaleLine(line: unknown): line is SaleLine {
  const l = line as SaleLine;
  return (
    typeof l?.transactionNo === "string" &&
    Number.isInteger(l.lineNo) &&
    typeof l.time === "string" &&
    !Number.isNaN(Date.parse(l.time)) &&
    (l.type === "sale" || l.type === "return" || l.type === "void") &&
    typeof l.productCode === "string" &&
    Number.isInteger(l.quantity) &&
    Number.isInteger(l.netAmount) &&
    (l.memberCardNo === null || typeof l.memberCardNo === "string")
  );
}

/** Upserts sale lines by Store + transaction number + line number. */
async function saveSaleLines(
  { db }: MonitoringContext,
  storeId: number,
  lines: unknown[],
  productIds: Map<string, number>,
): Promise<void> {
  const rows = lines.map((line) => {
    if (!isSaleLine(line)) throw new StoreSystemError("Data penjualan tidak sesuai kontrak");
    const productId = productIds.get(line.productCode);
    if (productId === undefined) throw new StoreSystemError(`Kode produk tidak dikenal: ${line.productCode}`);
    const soldAt = new Date(line.time);
    return {
      storeId,
      transactionNo: line.transactionNo,
      lineNo: line.lineNo,
      soldAt,
      businessDay: businessDayOf(soldAt),
      type: line.type,
      productId,
      quantity: line.quantity,
      netAmount: line.netAmount,
      memberCardNo: line.memberCardNo,
    };
  });
  for (let i = 0; i < rows.length; i += INSERT_BATCH) {
    await db
      .insert(saleLines)
      .values(rows.slice(i, i + INSERT_BATCH))
      .onConflictDoUpdate({
        target: [saleLines.storeId, saleLines.transactionNo, saleLines.lineNo],
        set: {
          soldAt: sql`excluded.sold_at`,
          businessDay: sql`excluded.business_day`,
          type: sql`excluded.type`,
          productId: sql`excluded.product_id`,
          quantity: sql`excluded.quantity`,
          netAmount: sql`excluded.net_amount`,
          memberCardNo: sql`excluded.member_card_no`,
        },
      });
  }
}

async function pullSalesOfStore(
  ctx: MonitoringContext,
  store: PulledStore,
  referenceTime: ReferenceTime,
  productIds: Map<string, number>,
  onProgress: PullOptions["onProgress"],
): Promise<StorePullResult> {
  const last = await lastSuccessfulPull(ctx, store.id, "sales");
  const firstPull = last === null;
  const since = firstPull
    ? startOfBusinessDay(addBusinessDays(businessDayOf(referenceTime), -HISTORY_DAYS))
    : new Date(last.getTime() - OVERLAP_MS);
  const firstDay = businessDayOf(since);
  const daysTotal = businessDaysBetween(firstDay, businessDayOf(referenceTime)).length;
  const base = { storeId: store.id, storeCode: store.code, storeName: store.name, firstPull };

  let recordCount = 0;
  try {
    const system = ctx.storeSystems(store);
    for (let start = since.getTime(); start < referenceTime.getTime(); start += CHUNK_MS) {
      const until = new Date(Math.min(start + CHUNK_MS, referenceTime.getTime()));
      const lines: unknown = await system.salesLines({ since: new Date(start), until, asOf: referenceTime });
      if (!Array.isArray(lines)) throw new StoreSystemError("Data penjualan tidak sesuai kontrak");
      await saveSaleLines(ctx, store.id, lines, productIds);
      recordCount += lines.length;
      const daysDone = businessDaysBetween(firstDay, businessDayOf(new Date(until.getTime() - 1))).length;
      onProgress?.({ phase: "history", storeCode: store.code, daysDone, daysTotal });
    }
  } catch (error) {
    const message = await recordFailure(ctx, store, "sales", referenceTime, error, recordCount);
    return { ...base, outcome: "failed", recordCount, error: message, becameConnected: false };
  }
  const becameConnected = await recordSuccess(ctx, store, "sales", referenceTime, recordCount);
  return { ...base, outcome: "success", recordCount, error: null, becameConnected };
}

const skipped = (store: PulledStore, error: string): StorePullResult => ({
  storeId: store.id,
  storeCode: store.code,
  storeName: store.name,
  outcome: "skipped",
  recordCount: 0,
  error,
  firstPull: false,
  becameConnected: false,
});

/**
 * Pulls each target Store in turn; a Deactivated Store is skipped, a failure
 * does not stop the others. A successful Pull that brings a Late Store back
 * within 2 hours closes its Late Period, then `afterSuccess` runs.
 */
async function eachStore(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions,
  pullOne: (store: PulledStore) => Promise<StorePullResult>,
  afterSuccess?: (store: PulledStore) => Promise<void>,
): Promise<StorePullResult[]> {
  const targets = await storesToPull(ctx, target);
  const results: StorePullResult[] = [];
  for (const [index, store] of targets.entries()) {
    options.onProgress?.({ phase: "start", storeCode: store.code, storeName: store.name, index, total: targets.length });
    const result =
      store.status === "deactivated" ? skipped(store, "Toko nonaktif tidak ditarik datanya") : await pullOne(store);
    if (result.outcome === "success") {
      await closeLatePeriodIfCaughtUp(ctx, store.id, referenceTime);
      await afterSuccess?.(store);
    }
    results.push(result);
    options.onProgress?.({ phase: "done", index, total: targets.length, result });
  }
  return results;
}

async function productIdsByCode({ db }: MonitoringContext): Promise<Map<string, number>> {
  const catalog = await db.select({ id: products.id, code: products.code }).from(products);
  return new Map(catalog.map((p) => [p.code, p.id]));
}

/**
 * Pulls sales lines from one Store or from every active Store, one Store at a
 * time, at a Reference Time. The first successful Pull of a Store brings in
 * 90 days of history; later Pulls bring in what is new since the last one.
 * A failure is recorded with its error and does not stop the other Stores.
 * Each successful Store Pull ends with the Sales Drop check.
 */
export async function pullSales(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions = {},
): Promise<StorePullResult[]> {
  const productIds = await productIdsByCode(ctx);
  return eachStore(
    ctx,
    target,
    referenceTime,
    options,
    (store) => pullSalesOfStore(ctx, store, referenceTime, productIds, options.onProgress),
    async (store) => {
      await checkSalesDrop(ctx, store.id, referenceTime);
    },
  );
}

function isStockBatch(batch: unknown): batch is StockBatch {
  const b = batch as StockBatch;
  return (
    typeof b?.batchNo === "string" &&
    typeof b.productCode === "string" &&
    Number.isInteger(b.quantity) &&
    b.quantity >= 0 &&
    typeof b.expiryDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(b.expiryDate)
  );
}

type OpenedStockout = { stockoutId: number; alertId: number | null; productId: number };

async function pullStockOfStore(
  ctx: MonitoringContext,
  store: PulledStore,
  referenceTime: ReferenceTime,
  productIds: Map<string, number>,
): Promise<StorePullResult> {
  const last = await lastSuccessfulPull(ctx, store.id, "stock");
  if (last && referenceTime < last) {
    return skipped(store, "Waktu acuan lebih awal dari tarikan stok terakhir toko ini");
  }
  const base = { storeId: store.id, storeCode: store.code, storeName: store.name, firstPull: last === null };

  let batches: { productId: number; batchNo: string; quantity: number; expiryDate: string }[];
  let recordCount = 0;
  try {
    const received: unknown = await ctx.storeSystems(store).stockBatches({ asOf: referenceTime });
    if (!Array.isArray(received)) throw new StoreSystemError("Data stok tidak sesuai kontrak");
    recordCount = received.length;
    const merged = new Map<string, { productId: number; batchNo: string; quantity: number; expiryDate: string }>();
    for (const batch of received) {
      if (!isStockBatch(batch)) throw new StoreSystemError("Data stok tidak sesuai kontrak");
      const productId = productIds.get(batch.productCode);
      if (productId === undefined) throw new StoreSystemError(`Kode produk tidak dikenal: ${batch.productCode}`);
      const key = `${productId}|${batch.batchNo}`;
      const existing = merged.get(key);
      if (existing) existing.quantity += batch.quantity;
      else merged.set(key, { productId, batchNo: batch.batchNo, quantity: batch.quantity, expiryDate: batch.expiryDate });
    }
    batches = [...merged.values()];
  } catch (error) {
    const message = await recordFailure(ctx, store, "stock", referenceTime, error, recordCount);
    return { ...base, outcome: "failed", recordCount, error: message, becameConnected: false };
  }

  const totals = new Map<number, number>();
  for (const b of batches) totals.set(b.productId, (totals.get(b.productId) ?? 0) + b.quantity);
  // A Not Connected Store never sends Alerts; this Pull may be what connects it.
  const sendsAlerts = store.status === "connected";

  const { becameConnected, opened } = await ctx.db.transaction(async (tx) => {
    const [pull] = await tx
      .insert(pulls)
      .values({ storeId: store.id, kind: "stock", referenceTime, outcome: "success", recordCount })
      .returning({ id: pulls.id });
    const connected = await tx
      .update(stores)
      .set({ status: "connected", connectedAt: referenceTime })
      .where(and(eq(stores.id, store.id), eq(stores.status, "not_connected")))
      .returning({ id: stores.id });

    await tx.delete(stockBatches).where(eq(stockBatches.storeId, store.id));
    const kept = batches.filter((b) => b.quantity > 0);
    for (let i = 0; i < kept.length; i += INSERT_BATCH) {
      await tx.insert(stockBatches).values(kept.slice(i, i + INSERT_BATCH).map((b) => ({ storeId: store.id, ...b })));
    }

    const carried = new Set(
      (
        await tx
          .select({ productId: carriedProducts.productId })
          .from(carriedProducts)
          .where(eq(carriedProducts.storeId, store.id))
      ).map((r) => r.productId),
    );
    // Every product reported, plus every Carried Product left out (it has no stock).
    const observed = [...new Set([...totals.keys(), ...carried])];
    for (let i = 0; i < observed.length; i += INSERT_BATCH) {
      await tx.insert(stockObservations).values(
        observed.slice(i, i + INSERT_BATCH).map((productId) => ({
          pullId: pull.id,
          storeId: store.id,
          productId,
          observedAt: referenceTime,
          quantity: totals.get(productId) ?? 0,
        })),
      );
    }
    const nowCarried = [...totals.entries()].filter(([id, qty]) => qty > 0 && !carried.has(id)).map(([id]) => id);
    if (nowCarried.length > 0) {
      await tx
        .insert(carriedProducts)
        .values(nowCarried.map((productId) => ({ storeId: store.id, productId, firstCarriedAt: referenceTime })))
        .onConflictDoNothing();
    }

    const open = new Set(
      (
        await tx
          .select({ productId: stockouts.productId })
          .from(stockouts)
          .where(and(eq(stockouts.storeId, store.id), isNull(stockouts.endedAt)))
      ).map((r) => r.productId),
    );
    const restocked = [...open].filter((id) => (totals.get(id) ?? 0) > 0);
    if (restocked.length > 0) {
      await tx
        .update(stockouts)
        .set({ endedAt: referenceTime })
        .where(and(eq(stockouts.storeId, store.id), isNull(stockouts.endedAt), inArray(stockouts.productId, restocked)));
    }
    // A product never carried here is not Out of Stock.
    const emptied = [...carried].filter((id) => (totals.get(id) ?? 0) === 0 && !open.has(id));
    const opened: OpenedStockout[] = [];
    for (const productId of emptied) {
      const [stockout] = await tx
        .insert(stockouts)
        .values({ storeId: store.id, productId, startedAt: referenceTime })
        .returning({ id: stockouts.id });
      const alertId = sendsAlerts
        ? await recordAlert(tx, {
            kind: "stockout",
            occurrence: `stockout:${stockout.id}`,
            storeId: store.id,
            productId,
            stockoutId: stockout.id,
            raisedAt: referenceTime,
          })
        : null;
      opened.push({ stockoutId: stockout.id, alertId, productId });
    }
    return { becameConnected: connected.length > 0, opened };
  });

  for (const stockout of opened) {
    if (stockout.alertId !== null) await sendStockoutAlert(ctx, stockout.alertId, store.id, stockout.productId, referenceTime);
  }
  return { ...base, outcome: "success", recordCount, error: null, becameConnected, stockoutsOpened: opened.length };
}

/**
 * Pulls current stock per Batch from one Store or every active Store at a
 * Reference Time. Each Pull records the total per product, which decides
 * Carried Products and opens or closes Stockouts; each new Stockout raises
 * one Alert to the Regional Managers of the Store's Region.
 */
export async function pullStock(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions = {},
): Promise<StorePullResult[]> {
  const productIds = await productIdsByCode(ctx);
  return eachStore(ctx, target, referenceTime, options, (store) => pullStockOfStore(ctx, store, referenceTime, productIds));
}

function isMember(value: unknown): value is Member {
  const m = value as Member;
  return (
    typeof m?.cardNo === "string" &&
    m.cardNo.length > 0 &&
    typeof m.name === "string" &&
    typeof m.phone === "string" &&
    typeof m.joinDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(m.joinDate) &&
    typeof m.homeStoreCode === "string"
  );
}

async function pullMembersOfStore(
  ctx: MonitoringContext,
  store: PulledStore,
  referenceTime: ReferenceTime,
  storeIds: Map<string, number>,
): Promise<StorePullResult> {
  const last = await lastSuccessfulPull(ctx, store.id, "members");
  if (last && referenceTime < last) {
    return skipped(store, "Waktu acuan lebih awal dari tarikan member terakhir toko ini");
  }
  const base = { storeId: store.id, storeCode: store.code, storeName: store.name, firstPull: last === null };

  let recordCount = 0;
  try {
    const received: unknown = await ctx.storeSystems(store).members({ since: last, asOf: referenceTime });
    if (!Array.isArray(received)) throw new StoreSystemError("Data member tidak sesuai kontrak");
    recordCount = received.length;
    const rows = received.map((m) => {
      if (!isMember(m)) throw new StoreSystemError("Data member tidak sesuai kontrak");
      const homeStoreId = storeIds.get(m.homeStoreCode);
      if (homeStoreId === undefined) throw new StoreSystemError(`Kode toko tidak dikenal: ${m.homeStoreCode}`);
      return { cardNo: m.cardNo, name: m.name, phone: m.phone, joinDate: m.joinDate, homeStoreId, pulledAt: referenceTime };
    });
    // A card number sent twice keeps its last record.
    const unique = [...new Map(rows.map((r) => [r.cardNo, r])).values()];
    const becameConnected = await ctx.db.transaction(async (tx) => {
      for (let i = 0; i < unique.length; i += INSERT_BATCH) {
        await tx
          .insert(members)
          .values(unique.slice(i, i + INSERT_BATCH))
          .onConflictDoUpdate({
            target: members.cardNo,
            set: {
              name: sql`excluded.name`,
              phone: sql`excluded.phone`,
              joinDate: sql`excluded.join_date`,
              homeStoreId: sql`excluded.home_store_id`,
              pulledAt: sql`excluded.pulled_at`,
            },
          });
      }
      await tx.insert(pulls).values({ storeId: store.id, kind: "members", referenceTime, outcome: "success", recordCount });
      const connected = await tx
        .update(stores)
        .set({ status: "connected", connectedAt: referenceTime })
        .where(and(eq(stores.id, store.id), eq(stores.status, "not_connected")))
        .returning({ id: stores.id });
      return connected.length > 0;
    });
    return { ...base, outcome: "success", recordCount, error: null, becameConnected };
  } catch (error) {
    const message = await recordFailure(ctx, store, "members", referenceTime, error, recordCount);
    return { ...base, outcome: "failed", recordCount, error: message, becameConnected: false };
  }
}

/**
 * Pulls Members from one Store or every active Store at a Reference Time: all
 * of them the first time, then those added or changed since the Store's last
 * successful Member Pull. Members are kept by card number.
 */
export async function pullMembers(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions = {},
): Promise<StorePullResult[]> {
  const codes = await ctx.db.select({ id: stores.id, code: stores.code }).from(stores);
  const storeIds = new Map(codes.map((s) => [s.code, s.id]));
  return eachStore(ctx, target, referenceTime, options, (store) => pullMembersOfStore(ctx, store, referenceTime, storeIds));
}

/**
 * "Tarik semua": sales, then stock, then Members, for one Store or every
 * active Store at one Reference Time.
 */
export async function pullEverything(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions & { onKind?: (kind: PullKind) => void } = {},
): Promise<{ kind: PullKind; results: StorePullResult[] }[]> {
  const runs: { kind: PullKind; results: StorePullResult[] }[] = [];
  for (const [kind, pull] of [
    ["sales", pullSales],
    ["stock", pullStock],
    ["members", pullMembers],
  ] as const) {
    options.onKind?.(kind);
    runs.push({ kind, results: await pull(ctx, target, referenceTime, options) });
  }
  return runs;
}

export type SalesAccuracy = {
  days: { businessDay: BusinessDay; ours: number; storeSystem: number; match: number }[];
  /** The worst day's match (1 = identical); 1 when there are no days. */
  lowestMatch: number;
};

/**
 * Compares our Net Sales per Business Day with the Store System's own daily
 * total (spec #1: at least 99.5%).
 */
export async function checkSalesAccuracy(
  ctx: MonitoringContext,
  storeId: number,
  range: { from: BusinessDay; to: BusinessDay },
  referenceTime: ReferenceTime,
): Promise<SalesAccuracy> {
  const [store] = await ctx.db
    .select({ code: stores.code, storeSystemUrl: stores.storeSystemUrl, accessToken: stores.accessToken })
    .from(stores)
    .where(eq(stores.id, storeId));
  if (!store) throw new NotFoundError();
  const theirs = await ctx.storeSystems(store).dailyNetSales({ ...range, asOf: referenceTime });
  const ours = await ctx.db
    .select({
      businessDay: saleLines.businessDay,
      netSales: sql<string>`sum(${saleLines.netAmount})`.mapWith(Number),
    })
    .from(saleLines)
    .where(
      and(
        eq(saleLines.storeId, storeId),
        inArray(
          saleLines.businessDay,
          theirs.map((d) => d.businessDay),
        ),
        sql`${saleLines.soldAt} <= ${referenceTime}`,
      ),
    )
    .groupBy(saleLines.businessDay);
  const oursByDay = new Map(ours.map((d) => [d.businessDay, d.netSales]));
  const days = theirs.map(({ businessDay, netSales }) => {
    const our = oursByDay.get(businessDay) ?? 0;
    const match = netSales === 0 ? (our === 0 ? 1 : 0) : Math.max(0, 1 - Math.abs(our - netSales) / Math.abs(netSales));
    return { businessDay, ours: our, storeSystem: netSales, match };
  });
  return { days, lowestMatch: days.reduce((lowest, d) => Math.min(lowest, d.match), 1) };
}

export type StorePullStatus = {
  storeId: number;
  storeCode: string;
  storeName: string;
  regionName: string;
  storeStatus: StoreStatus;
  /** Reference Time of the last successful Pull per kind. */
  lastSuccess: Record<PullKind, Date | null>;
  /** The Store's most recent Pull, when it failed. */
  lastFailure: { kind: PullKind; referenceTime: Date; error: string } | null;
};

/** The last successful Pull per kind, and a failing latest Pull, of every Store the user may see. */
export async function listPullStatus(ctx: MonitoringContext, user: ActingUser): Promise<StorePullStatus[]> {
  const visible = await listVisibleStores(ctx, user);
  if (visible.length === 0) return [];
  const ids = visible.map((s) => s.id);
  const successes = await ctx.db
    .select({ storeId: pulls.storeId, kind: pulls.kind, at: max(pulls.referenceTime) })
    .from(pulls)
    .where(and(inArray(pulls.storeId, ids), eq(pulls.outcome, "success")))
    .groupBy(pulls.storeId, pulls.kind);
  const latest = await ctx.db
    .selectDistinctOn([pulls.storeId], {
      storeId: pulls.storeId,
      kind: pulls.kind,
      referenceTime: pulls.referenceTime,
      outcome: pulls.outcome,
      error: pulls.error,
    })
    .from(pulls)
    .where(inArray(pulls.storeId, ids))
    .orderBy(pulls.storeId, desc(pulls.id));

  return visible.map((store) => {
    const lastSuccess: Record<PullKind, Date | null> = { sales: null, stock: null, members: null };
    for (const s of successes) if (s.storeId === store.id) lastSuccess[s.kind] = s.at;
    const last = latest.find((p) => p.storeId === store.id);
    return {
      storeId: store.id,
      storeCode: store.code,
      storeName: store.name,
      regionName: store.regionName,
      storeStatus: store.status,
      lastSuccess,
      lastFailure:
        last && last.outcome === "failed"
          ? { kind: last.kind, referenceTime: last.referenceTime, error: last.error ?? "" }
          : null,
    };
  });
}

/** Reference Time of the latest successful Pull of a kind among the Stores the user may see. */
export async function lastPullAt(ctx: MonitoringContext, user: ActingUser, kind: PullKind): Promise<Date | null> {
  const [row] = await ctx.db
    .select({ at: max(pulls.referenceTime) })
    .from(pulls)
    .innerJoin(stores, eq(stores.id, pulls.storeId))
    .where(and(eq(pulls.kind, kind), eq(pulls.outcome, "success"), storeScopeCondition(user.scope)));
  return row?.at ?? null;
}

/** Reference Time of the latest successful sales Pull among the Stores the user may see. */
export function lastSalesPullAt(ctx: MonitoringContext, user: ActingUser): Promise<Date | null> {
  return lastPullAt(ctx, user, "sales");
}
