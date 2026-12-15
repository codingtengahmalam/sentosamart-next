import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { addBusinessDays, businessDayOf, weekdayOf, type BusinessDay } from "@/lib/business-day";
import { user } from "@/lib/db/auth-schema";
import { regions, reportDeliveries, scheduledReportRecipients, scheduledReports, stores, userAccess } from "@/lib/db/schema";
import { renderEmail } from "@/lib/email/layout";
import { ROLE_LABELS } from "@/lib/roles";
import { formatBusinessDay, formatDayRange, formatDelta, formatNumber, formatPercent, formatRupiah } from "@/lib/format";

import { biLeads } from "./alerts";
import type { ActingUser, MonitoringContext, ReferenceTime } from "./context";
import { NotFoundError, ValidationError } from "./errors";
import { slug } from "./exports";
import { buildReportData, resolveAuthorisedScope, type ReportData, type ReportRange, type ReportScope } from "./reports";
import { requireVisibleRegion, requireVisibleStore } from "./scope";

/** A failed send is tried again up to 3 times straight away: 4 attempts in all. */
export const SEND_ATTEMPTS = 4;

export type ReportCadence = "daily" | "weekly" | "monthly";

export const CADENCE_LABEL: Record<ReportCadence, string> = { daily: "Harian", weekly: "Mingguan", monthly: "Bulanan" };

export type ScheduledReportInput = {
  name: string;
  cadence: ReportCadence;
  scope: ReportScope;
  recipientIds: string[];
};

export type RecipientOption = { id: string; name: string; email: string; roleLabel: string };

/** Only BI Leads manage Scheduled Reports and see their deliveries; to anyone else they do not exist. */
function requireBiLead(actor: ActingUser) {
  if (actor.role !== "bi_lead") throw new NotFoundError();
}

/**
 * Users whose Location Scope covers a Report's scope, who may receive it:
 * all-Store roles for any scope, a Region's Regional Managers for that Region
 * or one of its Stores, a Store's Store Managers for that Store. Never the
 * Admin, never disabled users.
 */
async function coveringUsers(ctx: MonitoringContext, scope: ReportScope): Promise<RecipientOption[]> {
  let regionId: number | null = null;
  let storeId: number | null = null;
  if (scope.kind === "region") regionId = scope.regionId;
  if (scope.kind === "store") {
    const [store] = await ctx.db.select({ regionId: stores.regionId }).from(stores).where(eq(stores.id, scope.storeId));
    if (!store) return [];
    regionId = store.regionId;
    storeId = scope.storeId;
  }
  const rows = await ctx.db
    .select({ id: user.id, name: user.name, email: user.email, role: userAccess.role })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(
      and(
        sql`coalesce(${user.banned}, false) = false`,
        sql`(${userAccess.role} in ('bi_lead', 'bi_analyst')
          or (${userAccess.role} = 'regional_manager' and ${userAccess.regionId} = ${regionId})
          or (${userAccess.role} = 'store_manager' and ${userAccess.storeId} = ${storeId}))`,
      ),
    )
    .orderBy(asc(user.name));
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, roleLabel: ROLE_LABELS[r.role] }));
}

/** Checks a Report scope exists (a BI Lead sees every Store); a Deactivated Store takes no new schedule. */
async function checkScope(ctx: MonitoringContext, actor: ActingUser, scope: ReportScope) {
  if (scope.kind === "region") await requireVisibleRegion(ctx, actor, scope.regionId);
  if (scope.kind === "store") {
    const store = await requireVisibleStore(ctx, actor, scope.storeId);
    if (store.status === "deactivated") throw new ValidationError("Toko ini sudah nonaktif.", "scope");
  }
}

/** The users a BI Lead may pick as recipients for a scope. */
export async function eligibleRecipients(
  ctx: MonitoringContext,
  actor: ActingUser,
  scope: ReportScope,
): Promise<RecipientOption[]> {
  requireBiLead(actor);
  await checkScope(ctx, actor, scope);
  return coveringUsers(ctx, scope);
}

export type RecipientCandidate = RecipientOption & {
  sees: { kind: "all" } | { kind: "region"; regionId: number } | { kind: "store"; storeId: number };
};

/**
 * Every user who could receive some Scheduled Report, with what they see, so
 * the form can offer those covering the scope being picked (the save checks
 * again with `eligibleRecipients`' rule).
 */
export async function recipientCandidates(ctx: MonitoringContext, actor: ActingUser): Promise<RecipientCandidate[]> {
  requireBiLead(actor);
  const rows = await ctx.db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: userAccess.role,
      regionId: userAccess.regionId,
      storeId: userAccess.storeId,
    })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(and(sql`coalesce(${user.banned}, false) = false`, sql`${userAccess.role} <> 'admin'`))
    .orderBy(asc(user.name));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    roleLabel: ROLE_LABELS[r.role],
    sees:
      r.role === "regional_manager"
        ? { kind: "region", regionId: r.regionId! }
        : r.role === "store_manager"
          ? { kind: "store", storeId: r.storeId! }
          : { kind: "all" },
  }));
}

const CADENCES: ReportCadence[] = ["daily", "weekly", "monthly"];

async function validated(ctx: MonitoringContext, actor: ActingUser, input: ScheduledReportInput) {
  const name = input.name.trim();
  if (!name) throw new ValidationError("Isi nama laporan.", "name");
  if (name.length > 100) throw new ValidationError("Nama laporan paling panjang 100 huruf.", "name");
  if (!CADENCES.includes(input.cadence)) throw new ValidationError("Pilih frekuensi.", "cadence");
  await checkScope(ctx, actor, input.scope);
  const recipientIds = [...new Set(input.recipientIds)];
  if (recipientIds.length === 0) throw new ValidationError("Pilih minimal satu penerima.", "recipients");
  const allowed = new Set((await coveringUsers(ctx, input.scope)).map((u) => u.id));
  if (recipientIds.some((id) => !allowed.has(id))) {
    throw new ValidationError("Ada penerima yang cakupannya tidak mencakup laporan ini.", "recipients");
  }
  const scope = input.scope;
  return {
    values: {
      name,
      cadence: input.cadence,
      scopeKind: scope.kind,
      regionId: scope.kind === "region" ? scope.regionId : null,
      storeId: scope.kind === "store" ? scope.storeId : null,
    },
    recipientIds,
  };
}

/** Creates a Scheduled Report; returns its id. */
export async function createScheduledReport(
  ctx: MonitoringContext,
  actor: ActingUser,
  input: ScheduledReportInput,
): Promise<number> {
  requireBiLead(actor);
  const { values, recipientIds } = await validated(ctx, actor, input);
  return ctx.db.transaction(async (tx) => {
    const [row] = await tx.insert(scheduledReports).values(values).returning({ id: scheduledReports.id });
    await tx.insert(scheduledReportRecipients).values(recipientIds.map((userId) => ({ scheduledReportId: row.id, userId })));
    return row.id;
  });
}

async function requireScheduledReport(ctx: MonitoringContext, id: number) {
  if (!Number.isSafeInteger(id)) throw new NotFoundError();
  const [row] = await ctx.db.select({ id: scheduledReports.id }).from(scheduledReports).where(eq(scheduledReports.id, id));
  if (!row) throw new NotFoundError();
}

/** Changes a Scheduled Report's name, cadence, scope and recipients. Periods already sent stay sent. */
export async function updateScheduledReport(
  ctx: MonitoringContext,
  actor: ActingUser,
  id: number,
  input: ScheduledReportInput,
): Promise<void> {
  requireBiLead(actor);
  await requireScheduledReport(ctx, id);
  const { values, recipientIds } = await validated(ctx, actor, input);
  await ctx.db.transaction(async (tx) => {
    await tx.update(scheduledReports).set(values).where(eq(scheduledReports.id, id));
    await tx.delete(scheduledReportRecipients).where(eq(scheduledReportRecipients.scheduledReportId, id));
    await tx.insert(scheduledReportRecipients).values(recipientIds.map((userId) => ({ scheduledReportId: id, userId })));
  });
}

/** Deletes a Scheduled Report. Its delivery history stays, under its name. */
export async function deleteScheduledReport(ctx: MonitoringContext, actor: ActingUser, id: number): Promise<void> {
  requireBiLead(actor);
  await requireScheduledReport(ctx, id);
  await ctx.db.delete(scheduledReports).where(eq(scheduledReports.id, id));
}

// ---------------------------------------------------------------------------
// Due periods

/** The first day of the month before `day`'s month, and the last. */
function previousMonth(day: BusinessDay): ReportRange {
  const lastDay = addBusinessDays(`${day.slice(0, 8)}01`, -1);
  return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
}

/**
 * The period a Scheduled Report covers when run on a Business Day, or null
 * when it is not due: daily covers yesterday; weekly is due on Mondays and
 * covers the previous Monday to Sunday; monthly is due on the 1st and covers
 * the previous calendar month.
 */
export function duePeriod(cadence: ReportCadence, day: BusinessDay): ReportRange | null {
  const yesterday = addBusinessDays(day, -1);
  switch (cadence) {
    case "daily":
      return { from: yesterday, to: yesterday };
    case "weekly":
      return weekdayOf(day) === 1 ? { from: addBusinessDays(day, -7), to: yesterday } : null;
    case "monthly":
      return day.endsWith("-01") ? previousMonth(day) : null;
  }
}

/** The next Business Day, from `today` on, a cadence is due. */
export function nextDueDay(cadence: ReportCadence, today: BusinessDay): BusinessDay {
  let day = today;
  while (duePeriod(cadence, day) === null) day = addBusinessDays(day, 1);
  return day;
}

/** `day`, unless its period starts after the Store closed. */
function dueWhileOpen(cadence: ReportCadence, day: BusinessDay, closedOn: BusinessDay | null): BusinessDay | null {
  if (closedOn === null) return day;
  return duePeriod(cadence, day)!.from <= closedOn ? day : null;
}

// ---------------------------------------------------------------------------
// Reads

export type ScheduledReportRow = {
  id: number;
  name: string;
  cadence: ReportCadence;
  scope: ReportScope;
  scopeLabel: string;
  recipients: { id: string; name: string; email: string }[];
  /** The next Business Day it is due, with no time (no scheduler, ADR 0005); null once its Store is deactivated. */
  nextDue: BusinessDay | null;
};

type StoredReport = typeof scheduledReports.$inferSelect;

const scopeOf = (r: StoredReport): ReportScope =>
  r.scopeKind === "region"
    ? { kind: "region", regionId: r.regionId! }
    : r.scopeKind === "store"
      ? { kind: "store", storeId: r.storeId! }
      : { kind: "all" };

async function loadReports(ctx: MonitoringContext, ids?: number[]) {
  const rows = await ctx.db
    .select({
      report: scheduledReports,
      regionName: regions.name,
      storeName: stores.name,
      storeStatus: stores.status,
      deactivatedAt: stores.deactivatedAt,
    })
    .from(scheduledReports)
    .leftJoin(regions, eq(regions.id, scheduledReports.regionId))
    .leftJoin(stores, eq(stores.id, scheduledReports.storeId))
    .where(ids ? inArray(scheduledReports.id, ids) : undefined)
    .orderBy(asc(scheduledReports.name), asc(scheduledReports.id));
  const recipients = rows.length
    ? await ctx.db
        .select({
          reportId: scheduledReportRecipients.scheduledReportId,
          id: user.id,
          name: user.name,
          email: user.email,
        })
        .from(scheduledReportRecipients)
        .innerJoin(user, eq(user.id, scheduledReportRecipients.userId))
        .where(
          inArray(
            scheduledReportRecipients.scheduledReportId,
            rows.map((r) => r.report.id),
          ),
        )
        .orderBy(asc(user.name))
    : [];
  return rows.map(({ report, regionName, storeName, storeStatus, deactivatedAt }) => ({
    report,
    scope: scopeOf(report),
    /**
     * The Business Day a Store's Scheduled Report's Store was deactivated, or
     * null. Periods starting by then still have data and are sent; later ones
     * are not due (no longer monitored, its history stays in Reports).
     */
    closedOn: storeStatus === "deactivated" ? businessDayOf(deactivatedAt ?? new Date(0)) : null,
    scopeLabel: regionName ?? (storeName ? `${storeName}${storeStatus === "deactivated" ? " (nonaktif)" : ""}` : "Semua toko"),
    recipients: recipients.filter((r) => r.reportId === report.id).map(({ id, name, email }) => ({ id, name, email })),
  }));
}

/** "Laporan terjadwal": every Scheduled Report with its scope, recipients and next due day. */
export async function listScheduledReports(
  ctx: MonitoringContext,
  actor: ActingUser,
  now: Date,
): Promise<ScheduledReportRow[]> {
  requireBiLead(actor);
  const today = businessDayOf(now);
  return (await loadReports(ctx)).map(({ report, scope, scopeLabel, recipients, closedOn }) => ({
    id: report.id,
    name: report.name,
    cadence: report.cadence,
    scope,
    scopeLabel,
    recipients,
    nextDue: dueWhileOpen(report.cadence, nextDueDay(report.cadence, today), closedOn),
  }));
}

/** One Scheduled Report, for the edit form. */
export async function getScheduledReport(
  ctx: MonitoringContext,
  actor: ActingUser,
  id: number,
  now: Date,
): Promise<ScheduledReportRow> {
  requireBiLead(actor);
  const row = (await listScheduledReports(ctx, actor, now)).find((r) => r.id === id);
  if (!row) throw new NotFoundError();
  return row;
}

export type ReportDeliveryRow = {
  id: number;
  scheduledReportId: number | null;
  reportName: string;
  periodFrom: BusinessDay;
  periodTo: BusinessDay;
  referenceTime: Date;
  status: "sending" | "sent" | "failed";
  attempts: number;
  recipientCount: number;
  failureReason: string | null;
};

/** "Riwayat pengiriman": Report Deliveries, newest run first. */
export async function listReportDeliveries(
  ctx: MonitoringContext,
  actor: ActingUser,
  options: { limit?: number } = {},
): Promise<ReportDeliveryRow[]> {
  requireBiLead(actor);
  return ctx.db
    .select({
      id: reportDeliveries.id,
      scheduledReportId: reportDeliveries.scheduledReportId,
      reportName: reportDeliveries.reportName,
      periodFrom: reportDeliveries.periodFrom,
      periodTo: reportDeliveries.periodTo,
      referenceTime: reportDeliveries.referenceTime,
      status: reportDeliveries.status,
      attempts: reportDeliveries.attempts,
      recipientCount: reportDeliveries.recipientCount,
      failureReason: reportDeliveries.failureReason,
    })
    .from(reportDeliveries)
    .orderBy(desc(reportDeliveries.referenceTime), desc(reportDeliveries.id))
    .limit(options.limit ?? 100);
}

// ---------------------------------------------------------------------------
// Runs

/** `Minggu 13 Des 2026`, `7 sampai 13 Des 2026`, `November 2026`. */
function periodLabel(cadence: ReportCadence, period: ReportRange): string {
  if (cadence === "monthly") return formatDayRange(period.from, period.to).replace(/^1 sampai \d+ /, "");
  if (period.from === period.to) {
    const weekday = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][weekdayOf(period.from)];
    return `${weekday} ${formatBusinessDay(period.from)}`;
  }
  return formatDayRange(period.from, period.to);
}

function attachmentName(name: string, period: ReportRange): string {
  return `laporan-${slug(name)}-${period.from}${period.from === period.to ? "" : `-sampai-${period.to}`}.pdf`;
}

function reportEmail(
  ctx: MonitoringContext,
  report: StoredReport,
  scopeLabel: string,
  period: ReportRange,
  data: ReportData,
  to: string[],
  pdf: Buffer,
) {
  const { sales } = data;
  const sizeLabel = `${formatNumber(Math.max(1, Math.round(pdf.length / 1024)))} KB`;
  return renderEmail({
    to,
    subject: `${report.name}, ${periodLabel(report.cadence, period)}`,
    badge: { label: "Laporan terjadwal", tone: "brand" },
    title: report.name,
    intro: `${periodLabel(report.cadence, period)}. ${scopeLabel}.`,
    rows: [
      {
        label: "Total penjualan",
        value: `${formatRupiah(sales.netSales)}${sales.change === null ? "" : `, ${formatDelta(sales.change)}`}`,
      },
      { label: "Kejadian stockout", value: formatNumber(data.stockouts) },
      { label: "Porsi penjualan member", value: sales.memberShare === null ? "–" : formatPercent(sales.memberShare) },
      { label: "Toko dengan data telat", value: formatNumber(data.lateStores.length) },
    ],
    attachment: { filename: attachmentName(report.name, period), content: pdf, contentType: "application/pdf", sizeLabel },
    action: { label: "Buka di modul", href: `${ctx.appUrl}/laporan` },
    footnote: `Jadwal: ${CADENCE_LABEL[report.cadence].toLowerCase()}. Ubah atau hentikan di menu Laporan.`,
  });
}

async function emailFailure(
  ctx: MonitoringContext,
  report: StoredReport,
  period: ReportRange,
  reason: string,
  attempts: number,
  recipientCount: number,
) {
  for (const lead of await biLeads(ctx)) {
    try {
      await ctx.email.send(
        renderEmail({
          to: [lead.email],
          subject: `[Laporan gagal] ${report.name}, ${periodLabel(report.cadence, period)}`,
          badge: { label: "Laporan gagal", tone: "negative" },
          title: `${report.name} gagal dikirim`,
          intro:
            attempts > 0
              ? `Sudah dicoba ${attempts} kali. Penerima belum menerima laporan periode ini.`
              : "Laporan tidak bisa dibuat. Penerima belum menerima laporan periode ini.",
          rows: [
            { label: "Periode", value: periodLabel(report.cadence, period) },
            { label: "Penerima", value: `${formatNumber(recipientCount)} orang` },
            { label: "Penyebab", value: reason },
          ],
          action: { label: "Lihat riwayat pengiriman", href: `${ctx.appUrl}/laporan` },
          footnote: "Jalankan laporan jatuh tempo lagi di Kontrol demo untuk mencoba periode ini lagi.",
        }),
      );
    } catch {
      // The Delivery is recorded as Failed either way; one BI Lead's failed email does not stop the others.
    }
  }
}

export type DeliveryResult = {
  scheduledReportId: number;
  reportName: string;
  period: ReportRange;
  /** `skipped`: the period was already sent (or is being sent). */
  outcome: "sent" | "failed" | "skipped";
  attempts: number;
  reason?: string;
};

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 500);

/**
 * "Kirim laporan jatuh tempo": runs every Scheduled Report due on the
 * Reference Time's Business Day. Each gets one Report Delivery per period:
 * a period already sent is skipped, a send is tried up to 4 times, and a
 * final failure marks the Delivery Failed and emails every BI Lead.
 */
export async function runDueReports(ctx: MonitoringContext, referenceTime: ReferenceTime): Promise<DeliveryResult[]> {
  const day = businessDayOf(referenceTime);
  const results: DeliveryResult[] = [];
  const due = (await loadReports(ctx))
    .map((entry) => ({ ...entry, period: duePeriod(entry.report.cadence, day) }))
    .filter((entry) => entry.period !== null && (entry.closedOn === null || entry.period.from <= entry.closedOn))
    .filter((entry): entry is typeof entry & { period: ReportRange } => entry.period !== null)
    .sort((a, b) => CADENCES.indexOf(a.report.cadence) - CADENCES.indexOf(b.report.cadence) || a.report.id - b.report.id);

  for (const { report, scope, scopeLabel, period } of due) {
    // Claim the period; a period sent (or being sent) by an earlier run conflicts and is skipped.
    const [claim] = await ctx.db
      .insert(reportDeliveries)
      .values({
        scheduledReportId: report.id,
        reportName: report.name,
        periodFrom: period.from,
        periodTo: period.to,
        referenceTime,
        status: "sending",
      })
      .onConflictDoNothing()
      .returning({ id: reportDeliveries.id });
    const base = { scheduledReportId: report.id, reportName: report.name, period };
    if (!claim) {
      results.push({ ...base, outcome: "skipped", attempts: 0 });
      continue;
    }

    // Recipients whose scope still covers the Report (one may have been disabled or moved since).
    const covering = new Set((await coveringUsers(ctx, scope)).map((u) => u.id));
    const to = (await loadReports(ctx, [report.id]))[0].recipients.filter((r) => covering.has(r.id)).map((r) => r.email);
    const finish = (values: Partial<typeof reportDeliveries.$inferInsert>) =>
      ctx.db
        .update(reportDeliveries)
        .set({ ...values, recipientCount: to.length, finishedAt: referenceTime })
        .where(eq(reportDeliveries.id, claim.id));

    let message: ReturnType<typeof reportEmail>;
    try {
      if (to.length === 0) throw new Error("Tidak ada penerima yang masih aktif dan mencakup laporan ini.");
      const resolved = await resolveAuthorisedScope(ctx, scope);
      const data = await buildReportData(ctx, resolved, period, { at: referenceTime, by: "Laporan terjadwal" });
      const pdf = await ctx.reportPdf({ scope, range: period, generatedBy: "Laporan terjadwal", generatedAt: referenceTime.getTime() });
      message = reportEmail(ctx, report, scopeLabel, period, data, to, pdf);
    } catch (error) {
      const reason = reasonOf(error);
      await finish({ status: "failed", attempts: 0, failureReason: reason });
      await emailFailure(ctx, report, period, reason, 0, to.length);
      results.push({ ...base, outcome: "failed", attempts: 0, reason });
      continue;
    }

    let attempts = 0;
    let lastError: unknown = null;
    while (attempts < SEND_ATTEMPTS) {
      attempts += 1;
      try {
        await ctx.email.send(message);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError === null) {
      await finish({ status: "sent", attempts });
      results.push({ ...base, outcome: "sent", attempts });
    } else {
      const reason = reasonOf(lastError);
      await finish({ status: "failed", attempts, failureReason: reason });
      await emailFailure(ctx, report, period, reason, attempts, to.length);
      results.push({ ...base, outcome: "failed", attempts, reason });
    }
  }
  return results;
}
