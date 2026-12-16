import { and, desc, eq, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";

import { businessDayOf, startOfBusinessDay } from "@/lib/business-day";
import { alertRecipients, alerts, latePeriods, products, regions, stockouts, stores } from "@/lib/db/schema";
import { formatMoment, formatPercent } from "@/lib/format";

import type { AlertKind } from "./alerts";
import type { ActingUser, MonitoringContext } from "./context";
import type { SalesDropDetails } from "./sales-drop";
import { storeScopeCondition } from "./scope";

/** How the UI and exports name each Alert kind. */
export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  stockout: "Stok habis",
  sales_drop: "Penjualan turun",
  late_store: "Data telat",
};

/** The Alert page's `jenis` filter values (also used by its export). */
export const ALERT_FILTER_KIND: Record<string, AlertKind> = {
  "stok-habis": "stockout",
  "penjualan-turun": "sales_drop",
  "data-telat": "late_store",
};

/** What happened, in one line: "Minyak goreng 2 L habis", "Penjualan −24,0% dari rata-rata Sabtu". */
export function alertHeadline(alert: AlertRow): string {
  switch (alert.kind) {
    case "stockout":
      return `${alert.productName ?? "Produk"} habis`;
    case "sales_drop":
      return alert.salesDrop
        ? `Penjualan −${formatPercent(Math.abs(alert.salesDrop.change))} dari rata-rata ${alert.salesDrop.weekday}`
        : "Penjualan turun";
    case "late_store":
      return alert.lateSince
        ? `Tidak ada data baru sejak ${formatMoment(alert.lateSince, alert.raisedAt)}`
        : "Data toko belum pernah lengkap";
  }
}

/**
 * Stockout and Late Store Alerts are `active` while their Stockout or Late
 * Period is open and `recovered` after; Sales Drop Alerts have no status.
 */
export type AlertStatus = "active" | "recovered" | null;

export type AlertRecipientRow = { name: string; email: string; outcome: "sent" | "failed" };

export type AlertRow = {
  id: number;
  kind: AlertKind;
  raisedAt: Date;
  storeId: number;
  storeCode: string;
  storeName: string;
  regionName: string;
  status: AlertStatus;
  /** Whom it was emailed to; empty when nobody receives it (a Region with no Regional Manager). */
  recipients: AlertRecipientRow[];
  /** Stockout Alerts. */
  productName: string | null;
  /** Late Store Alerts: the last successful Pull before the Late Period (null: never pulled). */
  lateSince: Date | null;
  /** Sales Drop Alerts. */
  salesDrop: SalesDropDetails | null;
};

export type AlertQuery = {
  kind?: AlertKind;
  /** Only Alerts emailed to the user. */
  toMe?: boolean;
  limit?: number;
  offset?: number;
};

function conditions(user: ActingUser, query: AlertQuery): SQL | undefined {
  return and(
    storeScopeCondition(user.scope),
    query.kind ? eq(alerts.kind, query.kind) : undefined,
    query.toMe
      ? sql`exists (select 1 from ${alertRecipients} r where r.alert_id = ${alerts.id} and r.user_id = ${user.id})`
      : undefined,
  );
}

/**
 * The Alerts raised for Stores in the user's Location Scope, newest first,
 * with their recipients and status (board 07).
 */
export async function listAlerts(
  ctx: MonitoringContext,
  user: ActingUser,
  query: AlertQuery = {},
): Promise<{ total: number; rows: AlertRow[] }> {
  const where = conditions(user, query);
  const [{ total }] = await ctx.db
    .select({ total: sql<string>`count(*)`.mapWith(Number) })
    .from(alerts)
    .innerJoin(stores, eq(stores.id, alerts.storeId))
    .where(where);
  const found = await ctx.db
    .select({
      id: alerts.id,
      kind: alerts.kind,
      raisedAt: alerts.raisedAt,
      storeId: stores.id,
      storeCode: stores.code,
      storeName: stores.name,
      regionName: regions.name,
      productName: products.name,
      stockoutEndedAt: stockouts.endedAt,
      lateEndedAt: latePeriods.endedAt,
      lateSince: latePeriods.lastSuccessAt,
      details: alerts.details,
    })
    .from(alerts)
    .innerJoin(stores, eq(stores.id, alerts.storeId))
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .leftJoin(products, eq(products.id, alerts.productId))
    .leftJoin(stockouts, eq(stockouts.id, alerts.stockoutId))
    .leftJoin(latePeriods, eq(latePeriods.id, alerts.latePeriodId))
    .where(where)
    .orderBy(desc(alerts.raisedAt), desc(alerts.id))
    .limit(query.limit ?? 50)
    .offset(query.offset ?? 0);

  const recipients = new Map<number, AlertRecipientRow[]>();
  if (found.length > 0) {
    const rows = await ctx.db
      .select({
        alertId: alertRecipients.alertId,
        name: alertRecipients.name,
        email: alertRecipients.email,
        outcome: alertRecipients.outcome,
      })
      .from(alertRecipients)
      .where(
        inArray(
          alertRecipients.alertId,
          found.map((a) => a.id),
        ),
      )
      .orderBy(alertRecipients.name);
    for (const { alertId, ...recipient } of rows) {
      recipients.set(alertId, [...(recipients.get(alertId) ?? []), recipient]);
    }
  }

  return {
    total,
    rows: found.map((a) => ({
      id: a.id,
      kind: a.kind,
      raisedAt: a.raisedAt,
      storeId: a.storeId,
      storeCode: a.storeCode,
      storeName: a.storeName,
      regionName: a.regionName,
      status:
        a.kind === "stockout"
          ? a.stockoutEndedAt
            ? "recovered"
            : "active"
          : a.kind === "late_store"
            ? a.lateEndedAt
              ? "recovered"
              : "active"
            : null,
      recipients: recipients.get(a.id) ?? [],
      productName: a.productName,
      lateSince: a.kind === "late_store" ? a.lateSince : null,
      salesDrop: a.kind === "sales_drop" ? (a.details as SalesDropDetails) : null,
    })),
  };
}

/** The Business Day of `now`, as instants. */
function dayOf(now: Date) {
  const start = startOfBusinessDay(businessDayOf(now));
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/**
 * The Alert badge: active Stockout and Late Store Alerts plus today's Sales
 * Drop Alerts, for Stores in the user's Location Scope.
 */
export async function countAlertsNeedingAttention(
  ctx: MonitoringContext,
  user: ActingUser,
  { now }: { now: Date },
): Promise<number> {
  const today = dayOf(now);
  const [{ count }] = await ctx.db
    .select({ count: sql<string>`count(*)`.mapWith(Number) })
    .from(alerts)
    .innerJoin(stores, eq(stores.id, alerts.storeId))
    .leftJoin(stockouts, eq(stockouts.id, alerts.stockoutId))
    .leftJoin(latePeriods, eq(latePeriods.id, alerts.latePeriodId))
    .where(
      and(
        storeScopeCondition(user.scope),
        sql`${stores.status} <> 'deactivated'`,
        or(
          and(eq(alerts.kind, "stockout"), isNull(stockouts.endedAt)),
          and(eq(alerts.kind, "late_store"), isNull(latePeriods.endedAt)),
          and(eq(alerts.kind, "sales_drop"), gte(alerts.raisedAt, today.start), lt(alerts.raisedAt, today.end)),
        ),
      ),
    );
  return count;
}

export type SalesDropToday = { storeId: number; storeName: string; change: number };

/** Today's Sales Drops in the user's Location Scope, biggest drop first (the blue Ringkasan callout). */
export async function salesDropsToday(
  ctx: MonitoringContext,
  user: ActingUser,
  { now }: { now: Date },
): Promise<SalesDropToday[]> {
  const today = dayOf(now);
  const rows = await ctx.db
    .select({ storeId: stores.id, storeName: stores.name, details: alerts.details })
    .from(alerts)
    .innerJoin(stores, eq(stores.id, alerts.storeId))
    .where(
      and(
        storeScopeCondition(user.scope),
        sql`${stores.status} <> 'deactivated'`,
        eq(alerts.kind, "sales_drop"),
        gte(alerts.raisedAt, today.start),
        lt(alerts.raisedAt, today.end),
      ),
    );
  return rows
    .map((r) => ({ storeId: r.storeId, storeName: r.storeName, change: (r.details as SalesDropDetails).change }))
    .sort((a, b) => a.change - b.change);
}
