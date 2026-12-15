import { and, asc, desc, eq, inArray, max, ne, sql } from "drizzle-orm";

import {
  addBusinessDays,
  businessDayOf,
  businessDaysBetween,
  startOfBusinessDay,
  type BusinessDay,
} from "@/lib/business-day";
import { products, pulls, saleLines, stores } from "@/lib/db/schema";
import { StoreSystemError, type SaleLine } from "@/lib/store-system/contract";

import type { ActingUser, MonitoringContext, ReferenceTime } from "./context";
import { NotFoundError } from "./errors";
import type { StoreStatus } from "./locations";
import { listVisibleStores, storeScopeCondition } from "./scope";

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

/**
 * Pulls sales lines from one Store or from every active Store, one Store at a
 * time, at a Reference Time. The first successful Pull of a Store brings in
 * 90 days of history; later Pulls bring in what is new since the last one.
 * A failure is recorded with its error and does not stop the other Stores.
 */
export async function pullSales(
  ctx: MonitoringContext,
  target: PullTarget,
  referenceTime: ReferenceTime,
  options: PullOptions = {},
): Promise<StorePullResult[]> {
  const targets = await storesToPull(ctx, target);
  const catalog = await ctx.db.select({ id: products.id, code: products.code }).from(products);
  const productIds = new Map(catalog.map((p) => [p.code, p.id]));
  const results: StorePullResult[] = [];
  for (const [index, store] of targets.entries()) {
    options.onProgress?.({ phase: "start", storeCode: store.code, storeName: store.name, index, total: targets.length });
    const result =
      store.status === "deactivated"
        ? {
            storeId: store.id,
            storeCode: store.code,
            storeName: store.name,
            outcome: "skipped" as const,
            recordCount: 0,
            error: "Toko nonaktif tidak ditarik datanya",
            firstPull: false,
            becameConnected: false,
          }
        : await pullSalesOfStore(ctx, store, referenceTime, productIds, options.onProgress);
    results.push(result);
    options.onProgress?.({ phase: "done", index, total: targets.length, result });
  }
  return results;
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

/** Reference Time of the latest successful sales Pull among the Stores the user may see. */
export async function lastSalesPullAt(ctx: MonitoringContext, user: ActingUser): Promise<Date | null> {
  const [row] = await ctx.db
    .select({ at: max(pulls.referenceTime) })
    .from(pulls)
    .innerJoin(stores, eq(stores.id, pulls.storeId))
    .where(and(eq(pulls.kind, "sales"), eq(pulls.outcome, "success"), storeScopeCondition(user.scope)));
  return row?.at ?? null;
}
