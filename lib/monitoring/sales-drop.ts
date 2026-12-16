import { and, eq, isNull, sql } from "drizzle-orm";

import {
  addBusinessDays,
  businessDayOf,
  startOfBusinessDay,
  timeOfBusinessDay,
  type BusinessDay,
} from "@/lib/business-day";
import { latePeriods, regions, salesDropEvaluations, stockouts, stores } from "@/lib/db/schema";
import { renderEmail } from "@/lib/email/layout";
import { formatDelta, formatNumber, formatPercent, formatRupiah, formatTime, weekdayName } from "@/lib/format";

import { deliverAlert, recordAlert, regionalManagersOf } from "./alerts";
import type { MonitoringContext, ReferenceTime } from "./context";
import { lateDays } from "./late";
import { BASELINE_DAYS, BASELINE_WEEKS, baselineDays, firstSaleDays } from "./sales";

/** Sales Drop is evaluated only from 10:00 WIB. */
export const SALES_DROP_FROM_MS = 10 * 3_600_000;
/** A result at least this far below the baseline is a Sales Drop. */
export const SALES_DROP_THRESHOLD = 0.2;

/** The figures a Sales Drop Alert showed (stored as its details). */
export type SalesDropDetails = {
  /** Net Sales of the day up to the Reference Time. */
  netSales: number;
  /** Average Net Sales up to the same time of day on the baseline days. */
  baselineNetSales: number;
  /** Relative change, e.g. -0.24. */
  change: number;
  transactions: number;
  baselineTransactions: number;
  /** Products Out of Stock at the Store at the Reference Time. */
  outOfStock: number;
  /** The baseline weekday, e.g. `Selasa`. */
  weekday: string;
};

const occurrence = (storeId: number, day: BusinessDay) => `sales_drop:${storeId}:${day}`;

/** Net Sales and transactions of one Store from `start` up to and including `end`. */
async function salesUpTo(ctx: MonitoringContext, storeId: number, start: Date, end: Date) {
  const result = await ctx.db.execute<{ net: string; tx: string }>(sql`
    select coalesce(sum(net_amount), 0) as net,
      count(distinct transaction_no) filter (where type = 'sale') as tx
    from sale_lines
    where store_id = ${storeId} and sold_at >= ${start.toISOString()}::timestamptz and sold_at <= ${end.toISOString()}::timestamptz
  `);
  const [row] = result.rows;
  return { netSales: Number(row?.net ?? 0), transactions: Number(row?.tx ?? 0) };
}

async function isLate({ db }: MonitoringContext, storeId: number): Promise<boolean> {
  const open = await db
    .select({ id: latePeriods.id })
    .from(latePeriods)
    .where(and(eq(latePeriods.storeId, storeId), isNull(latePeriods.endedAt)));
  return open.length > 0;
}

/** Claims the Store's one evaluation of the Business Day; false when an earlier Pull already had it. */
async function claimEvaluation(
  { db }: MonitoringContext,
  storeId: number,
  day: BusinessDay,
  referenceTime: ReferenceTime,
): Promise<boolean> {
  const claimed = await db
    .insert(salesDropEvaluations)
    .values({ storeId, businessDay: day, evaluatedAt: referenceTime })
    .onConflictDoNothing()
    .returning({ storeId: salesDropEvaluations.storeId });
  return claimed.length > 0;
}

/**
 * The Sales Drop check, run at the end of a Store's successful sales Pull.
 * From 10:00 WIB, evaluated at most once per Store per Business Day: the
 * first Pull that can evaluate claims the day, and later Pulls skip it. A
 * Store that is Late is skipped without using up the day. Net Sales up to the Reference Time's time of day
 * are compared with the average up to the same time on the 4 most recent
 * same weekdays without a Late Period within 8 weeks; with fewer than 4 no
 * evaluation. 20% or more below is a Sales Drop, emailed to the Region's
 * Regional Managers. Returns whether it raised an Alert.
 */
export async function checkSalesDrop(
  ctx: MonitoringContext,
  storeId: number,
  referenceTime: ReferenceTime,
): Promise<boolean> {
  const sinceMidnight = timeOfBusinessDay(referenceTime);
  if (sinceMidnight < SALES_DROP_FROM_MS) return false;
  const today = businessDayOf(referenceTime);
  if (await isLate(ctx, storeId)) return false;

  const [firstDays, late] = await Promise.all([
    firstSaleDays(ctx, [storeId]),
    lateDays(ctx, [storeId], { from: addBusinessDays(today, -7 * BASELINE_WEEKS), to: addBusinessDays(today, -1) }),
  ]);
  const days = baselineDays(today, firstDays.get(storeId), late.get(storeId));
  if (!days) return false;
  if (!(await claimEvaluation(ctx, storeId, today, referenceTime))) return false;

  const current = await salesUpTo(ctx, storeId, startOfBusinessDay(today), referenceTime);
  let baselineSum = 0;
  let baselineTransactions = 0;
  for (const day of days) {
    const start = startOfBusinessDay(day);
    const figures = await salesUpTo(ctx, storeId, start, new Date(start.getTime() + sinceMidnight));
    baselineSum += figures.netSales;
    baselineTransactions += figures.transactions;
  }
  if (baselineSum <= 0) return false;
  // At least 20% below the average: netSales <= 0.8 × sum / 4, in whole Rupiah.
  const drop = current.netSales * BASELINE_DAYS * 5 <= baselineSum * 4;
  if (!drop) return false;

  const baselineNetSales = baselineSum / BASELINE_DAYS;
  const [{ count: outOfStock }] = await ctx.db
    .select({ count: sql<string>`count(*)`.mapWith(Number) })
    .from(stockouts)
    .where(and(eq(stockouts.storeId, storeId), isNull(stockouts.endedAt)));
  const details: SalesDropDetails = {
    netSales: current.netSales,
    baselineNetSales,
    change: (current.netSales - baselineNetSales) / baselineNetSales,
    transactions: current.transactions,
    baselineTransactions: baselineTransactions / BASELINE_DAYS,
    outOfStock,
    weekday: weekdayName(referenceTime),
  };
  const alertId = await recordAlert(ctx.db, {
    kind: "sales_drop",
    occurrence: occurrence(storeId, today),
    storeId,
    raisedAt: referenceTime,
    details,
  });
  if (alertId === null) return false;
  await sendSalesDropAlert(ctx, alertId, storeId, details, referenceTime);
  return true;
}

/** Board 12, "Penjualan turun", to every Regional Manager of the Store's Region. */
async function sendSalesDropAlert(
  ctx: MonitoringContext,
  alertId: number,
  storeId: number,
  details: SalesDropDetails,
  referenceTime: ReferenceTime,
): Promise<void> {
  const [store] = await ctx.db
    .select({ name: stores.name, regionId: stores.regionId, regionName: regions.name })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .where(eq(stores.id, storeId));
  const time = formatTime(referenceTime);
  const drop = formatPercent(Math.abs(details.change));
  const transactionChange =
    details.baselineTransactions > 0
      ? (details.transactions - details.baselineTransactions) / details.baselineTransactions
      : null;
  const link = new URL("/penjualan", ctx.appUrl);
  link.searchParams.set("toko", String(storeId));
  await deliverAlert(ctx, alertId, await regionalManagersOf(ctx, store.regionId), (recipient) =>
    renderEmail({
      to: [recipient.email],
      subject: `[Penjualan turun] ${store.name} ▼ ${drop} hari ini`,
      badge: { label: "Penjualan turun", tone: "info" },
      title: `Penjualan ${store.name} turun ${drop}`,
      intro: `Dibanding rata-rata ${BASELINE_DAYS} hari ${details.weekday} terakhir yang datanya lengkap, sampai jam yang sama.`,
      rows: [
        { label: `Penjualan sampai ${time}`, value: formatRupiah(details.netSales) },
        { label: `Rata-rata ${details.weekday} sampai ${time}`, value: formatRupiah(Math.round(details.baselineNetSales)) },
        {
          label: "Transaksi",
          value: `${formatNumber(details.transactions)}${transactionChange === null ? "" : `, ${formatDelta(transactionChange)}`}`,
        },
        { label: "Produk habis di toko ini", value: formatNumber(details.outOfStock) },
        { label: "Wilayah", value: store.regionName },
      ],
      action: { label: "Telusuri penjualan toko", href: link.toString() },
      footnote: "Alert ini dikirim sekali per toko per hari.",
    }),
  );
}
