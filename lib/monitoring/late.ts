import { and, desc, eq, gt, inArray, isNull, lt, lte, max, or } from "drizzle-orm";

import { businessDayOf, startOfBusinessDay, type BusinessDay } from "@/lib/business-day";
import { latePeriods, pulls, regions, stores } from "@/lib/db/schema";
import { renderEmail } from "@/lib/email/layout";
import { formatMoment, formatNumber } from "@/lib/format";

import { biLeads, deliverAlert, recordAlert } from "./alerts";
import type { ActingUser, MonitoringContext, ReferenceTime } from "./context";
import type { StoreStatus } from "./locations";
import { listVisibleStores, liveStoresIn, type LocationFilter } from "./scope";

/** A Store is Late when its oldest last successful Pull is more than this before the Reference Time. */
export const LATE_AFTER_MS = 2 * 3_600_000;

const KINDS = ["sales", "stock", "members"] as const;
type Kind = (typeof KINDS)[number];

type Db = Pick<MonitoringContext["db"], "select">;

/** The last successful Pull per kind of each Store. */
async function lastSuccesses(db: Db, storeIds: number[]): Promise<Map<number, Record<Kind, Date | null>>> {
  const result = new Map<number, Record<Kind, Date | null>>();
  for (const id of storeIds) result.set(id, { sales: null, stock: null, members: null });
  if (storeIds.length === 0) return result;
  const rows = await db
    .select({ storeId: pulls.storeId, kind: pulls.kind, at: max(pulls.referenceTime) })
    .from(pulls)
    .where(and(inArray(pulls.storeId, storeIds), eq(pulls.outcome, "success")))
    .groupBy(pulls.storeId, pulls.kind);
  for (const r of rows) result.get(r.storeId)![r.kind] = r.at;
  return result;
}

/** The oldest of the last successful Pulls across kinds; null when a kind was never pulled. */
function oldest(last: Record<Kind, Date | null>): Date | null {
  let found: Date | null = null;
  for (const kind of KINDS) {
    const at = last[kind];
    if (!at) return null;
    if (!found || at < found) found = at;
  }
  return found;
}

/**
 * Late when the oldest last successful Pull is more than 2 hours before the
 * Reference Time. A kind never pulled counts from the moment the Store was
 * connected (its first successful Pull), so a newly connected Store has 2
 * hours to complete its other Pulls.
 */
const isLateAt = (last: Record<Kind, Date | null>, connectedAt: Date | null, referenceTime: Date) => {
  let old: Date | null = null;
  for (const kind of KINDS) {
    const at = last[kind] ?? connectedAt;
    if (!at) return true;
    if (!old || at < old) old = at;
  }
  return referenceTime.getTime() - old!.getTime() > LATE_AFTER_MS;
};

/** Closes the Store's open Late Period, unless it started after this Reference Time. */
const closeOpenLatePeriod = (ctx: MonitoringContext, storeId: number, referenceTime: Date) =>
  ctx.db
    .update(latePeriods)
    .set({ endedAt: referenceTime })
    .where(and(eq(latePeriods.storeId, storeId), isNull(latePeriods.endedAt), lte(latePeriods.startedAt, referenceTime)));

export type LateCheckResult = {
  storeId: number;
  storeCode: string;
  storeName: string;
  late: boolean;
  /** This check opened a Late Period (and its Alert). */
  opened: boolean;
  /** The oldest last successful Pull; null when a kind was never pulled. */
  lastSuccessAt: Date | null;
};

/**
 * The Late Store check at a Reference Time. Each connected Store whose oldest
 * last successful Pull (sales, stock, Members) is more than 2 hours old opens
 * a Late Period, unless one is open, and one Alert to every BI Lead. Not
 * Connected and Deactivated Stores are never Late.
 */
export async function checkLateStores(ctx: MonitoringContext, referenceTime: ReferenceTime): Promise<LateCheckResult[]> {
  const connected = await ctx.db
    .select({ id: stores.id, code: stores.code, name: stores.name, connectedAt: stores.connectedAt })
    .from(stores)
    .where(eq(stores.status, "connected"))
    .orderBy(stores.code);
  const last = await lastSuccesses(ctx.db, connected.map((s) => s.id));
  const results: LateCheckResult[] = [];
  const toSend: { alertId: number; storeId: number; lastSuccessAt: Date | null }[] = [];

  for (const store of connected) {
    const lastSuccessAt = oldest(last.get(store.id)!);
    const late = isLateAt(last.get(store.id)!, store.connectedAt, referenceTime);
    let opened = false;
    if (late) {
      const sent = await ctx.db.transaction(async (tx) => {
        const [period] = await tx
          .insert(latePeriods)
          .values({ storeId: store.id, startedAt: referenceTime, lastSuccessAt })
          .onConflictDoNothing()
          .returning({ id: latePeriods.id });
        if (!period) return null;
        const alertId = await recordAlert(tx, {
          kind: "late_store",
          occurrence: `late:${period.id}`,
          storeId: store.id,
          latePeriodId: period.id,
          raisedAt: referenceTime,
        });
        return alertId;
      });
      if (sent !== null) {
        opened = true;
        toSend.push({ alertId: sent, storeId: store.id, lastSuccessAt });
      }
    } else {
      // A Pull already closes it; this only tidies a period left open.
      await closeOpenLatePeriod(ctx, store.id, referenceTime);
    }
    results.push({ storeId: store.id, storeCode: store.code, storeName: store.name, late, opened, lastSuccessAt });
  }

  for (const alert of toSend) await sendLateStoreAlert(ctx, alert.alertId, alert.storeId, alert.lastSuccessAt, referenceTime);
  return results;
}

/**
 * After a successful Pull: closes the Store's open Late Period when the Pull
 * brought every kind back within 2 hours of its Reference Time. A Pull at a
 * Reference Time before the period started leaves it open.
 */
export async function closeLatePeriodIfCaughtUp(
  ctx: MonitoringContext,
  storeId: number,
  referenceTime: ReferenceTime,
): Promise<void> {
  const last = (await lastSuccesses(ctx.db, [storeId])).get(storeId)!;
  const [store] = await ctx.db.select({ connectedAt: stores.connectedAt }).from(stores).where(eq(stores.id, storeId));
  if (isLateAt(last, store?.connectedAt ?? null, referenceTime)) return;
  await closeOpenLatePeriod(ctx, storeId, referenceTime);
}

/**
 * The Late Store Alert (board 12, "Data telat") to every BI Lead. "Percobaan
 * gagal" counts the failed Pulls since the oldest last successful Pull.
 */
async function sendLateStoreAlert(
  ctx: MonitoringContext,
  alertId: number,
  storeId: number,
  lastSuccessAt: Date | null,
  referenceTime: ReferenceTime,
): Promise<void> {
  const [store] = await ctx.db
    .select({ name: stores.name, regionName: regions.name, connectedAt: stores.connectedAt })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .where(eq(stores.id, storeId));
  const since = lastSuccessAt ?? store.connectedAt ?? referenceTime;
  const failures = await ctx.db
    .select({ error: pulls.error, at: pulls.referenceTime })
    .from(pulls)
    .where(
      and(
        eq(pulls.storeId, storeId),
        eq(pulls.outcome, "failed"),
        gt(pulls.referenceTime, since),
        lt(pulls.referenceTime, new Date(referenceTime.getTime() + 1)),
      ),
    )
    .orderBy(desc(pulls.referenceTime), desc(pulls.id));
  const cause = failures[0]?.error ?? "Belum ada tarikan baru";
  const sinceText = formatMoment(since, referenceTime);
  const link = new URL("/status-data", ctx.appUrl);
  await deliverAlert(ctx, alertId, await biLeads(ctx), (recipient) =>
    renderEmail({
      to: [recipient.email],
      subject: `[Data telat] ${store.name} tidak bisa ditarik sejak ${sinceText}`,
      badge: { label: "Data telat", tone: "warning" },
      title: `Data ${store.name} telat lebih dari 2 jam`,
      intro: "Angka toko ini di dashboard dan laporan belum lengkap.",
      rows: [
        { label: "Tarikan terakhir berhasil", value: lastSuccessAt ? `${sinceText} WIB` : "Belum lengkap" },
        { label: "Percobaan gagal", value: `${formatNumber(failures.length)} kali` },
        { label: "Penyebab", value: cause },
        { label: "Wilayah", value: store.regionName },
      ],
      action: { label: "Lihat status data toko", href: link.toString() },
      footnote: "Alert ini tidak dikirim ulang sampai data toko masuk lagi.",
    }),
  );
}

export type OpenLatePeriod = { id: number; startedAt: Date; lastSuccessAt: Date | null };

/** Open Late Periods of the live Stores in the user's scope (narrowed by the filter), by Store. */
export async function lateStores(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: LocationFilter,
): Promise<Map<number, OpenLatePeriod>> {
  const live = await liveStoresIn(ctx, user, filter);
  if (live.length === 0) return new Map();
  const rows = await ctx.db
    .select({
      id: latePeriods.id,
      storeId: latePeriods.storeId,
      startedAt: latePeriods.startedAt,
      lastSuccessAt: latePeriods.lastSuccessAt,
    })
    .from(latePeriods)
    .innerJoin(stores, eq(stores.id, latePeriods.storeId))
    .where(
      and(
        isNull(latePeriods.endedAt),
        eq(stores.status, "connected"),
        inArray(
          latePeriods.storeId,
          live.map((s) => s.id),
        ),
      ),
    );
  return new Map(rows.map((r) => [r.storeId, { id: r.id, startedAt: r.startedAt, lastSuccessAt: r.lastSuccessAt }]));
}

/** Late Stores in the user's scope, for the sidebar badge. */
export async function countLateStores(ctx: MonitoringContext, user: ActingUser): Promise<number> {
  return (await lateStores(ctx, user, {})).size;
}

export type DataStatus = "late" | "new" | "on_time";

export type StoreDataStatus = {
  storeId: number;
  storeCode: string;
  storeName: string;
  regionName: string;
  storeStatus: StoreStatus;
  status: DataStatus;
  lastSuccess: Record<Kind, Date | null>;
  /** For a Late Store: its open Late Period. */
  late: OpenLatePeriod | null;
  /** When the Store was added (for "Toko baru, ditambahkan …"). */
  createdAt: Date;
};

/**
 * Status data toko (board 08): every Store of the scope that is not
 * Deactivated, with its last successful Pull per kind and its status —
 * Telat (an open Late Period), Toko baru (Not Connected) or Tepat waktu.
 */
export async function listDataStatus(ctx: MonitoringContext, user: ActingUser): Promise<StoreDataStatus[]> {
  const visible = await listVisibleStores(ctx, user, { statuses: ["connected", "not_connected"] });
  if (visible.length === 0) return [];
  const ids = visible.map((s) => s.id);
  const [last, open, created] = await Promise.all([
    lastSuccesses(ctx.db, ids),
    lateStores(ctx, user, {}),
    ctx.db.select({ id: stores.id, createdAt: stores.createdAt }).from(stores).where(inArray(stores.id, ids)),
  ]);
  const createdAt = new Map(created.map((s) => [s.id, s.createdAt]));
  const order: Record<DataStatus, number> = { late: 0, new: 1, on_time: 2 };
  return visible
    .map((s) => {
      const late = open.get(s.id) ?? null;
      const status: DataStatus = s.status === "not_connected" ? "new" : late ? "late" : "on_time";
      return {
        storeId: s.id,
        storeCode: s.code,
        storeName: s.name,
        regionName: s.regionName,
        storeStatus: s.status,
        status,
        lastSuccess: last.get(s.id)!,
        late,
        createdAt: createdAt.get(s.id)!,
      };
    })
    .sort(
      (a, b) =>
        order[a.status] - order[b.status] ||
        (a.late && b.late ? a.late.startedAt.getTime() - b.late.startedAt.getTime() : 0) ||
        a.regionName.localeCompare(b.regionName) ||
        a.storeName.localeCompare(b.storeName),
    );
}

/**
 * The Business Days on which each Store had a Late Period, between two days.
 * The weekday baseline leaves these days out.
 */
export async function lateDays(
  ctx: MonitoringContext,
  storeIds: number[],
  range: { from: BusinessDay; to: BusinessDay },
): Promise<Map<number, Set<BusinessDay>>> {
  const result = new Map<number, Set<BusinessDay>>();
  if (storeIds.length === 0) return result;
  const start = startOfBusinessDay(range.from);
  const end = new Date(startOfBusinessDay(range.to).getTime() + 86_400_000);
  const rows = await ctx.db
    .select({ storeId: latePeriods.storeId, startedAt: latePeriods.startedAt, endedAt: latePeriods.endedAt })
    .from(latePeriods)
    .where(
      and(
        inArray(latePeriods.storeId, storeIds),
        lt(latePeriods.startedAt, end),
        or(isNull(latePeriods.endedAt), gt(latePeriods.endedAt, start)),
      ),
    );
  for (const r of rows) {
    const days = result.get(r.storeId) ?? new Set<BusinessDay>();
    const from = r.startedAt < start ? start : r.startedAt;
    const until = r.endedAt === null || r.endedAt > end ? end : r.endedAt;
    for (let t = startOfBusinessDay(businessDayOf(from)).getTime(); t < until.getTime(); t += 86_400_000) {
      days.add(businessDayOf(new Date(t)));
    }
    result.set(r.storeId, days);
  }
  return result;
}

export type DataFreshness = {
  /** Connected live Stores in scope. */
  connected: number;
  /** Of those, Stores with an open Late Period. */
  late: number;
  /** Per kind: Stores not Late whose last successful Pull is within 2 hours of `now`, and the latest one. */
  kinds: { kind: Kind; fresh: number; latest: Date | null }[];
};

/** "Kesegaran data" (board 01): how many Stores have fresh sales, stock and Member data. */
export async function dataFreshness(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: LocationFilter & { now: Date },
): Promise<DataFreshness> {
  const connected = (await liveStoresIn(ctx, user, filter)).filter((s) => s.status === "connected");
  const ids = connected.map((s) => s.id);
  const [last, open] = await Promise.all([lastSuccesses(ctx.db, ids), lateStores(ctx, user, filter)]);
  const kinds = KINDS.map((kind) => {
    let fresh = 0;
    let latest: Date | null = null;
    for (const id of ids) {
      const at = last.get(id)![kind];
      if (!at) continue;
      // A Store with an open Late Period is not fresh, whatever this kind's time.
      if (!open.has(id) && filter.now.getTime() - at.getTime() <= LATE_AFTER_MS) fresh += 1;
      if (!latest || at > latest) latest = at;
    }
    return { kind, fresh, latest };
  });
  return { connected: ids.length, late: open.size, kinds };
}
