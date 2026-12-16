import { and, asc, eq, sql } from "drizzle-orm";

import { alertRecipients, alerts, user, userAccess } from "@/lib/db/schema";
import type { EmailMessage } from "@/lib/email/types";

import type { MonitoringContext } from "./context";

/** A transaction or the database: Alerts are recorded with the change that raised them. */
type Db = Pick<MonitoringContext["db"], "insert" | "select">;

export type AlertKind = (typeof alerts.$inferInsert)["kind"];

export type NewAlert = {
  kind: AlertKind;
  /** One Alert per occurrence, e.g. `stockout:42`. */
  occurrence: string;
  storeId: number;
  productId?: number;
  stockoutId?: number;
  latePeriodId?: number;
  raisedAt: Date;
  details?: Record<string, unknown>;
};

/** Records an Alert for its occurrence; null when that occurrence already has one. */
export async function recordAlert(db: Db, alert: NewAlert): Promise<number | null> {
  const [row] = await db
    .insert(alerts)
    .values(alert)
    .onConflictDoNothing({ target: alerts.occurrence })
    .returning({ id: alerts.id });
  return row?.id ?? null;
}

export type AlertRecipient = { id: string; name: string; email: string };

/** Every BI Lead who is not disabled. */
export async function biLeads({ db }: MonitoringContext): Promise<AlertRecipient[]> {
  return db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(and(eq(userAccess.role, "bi_lead"), sql`coalesce(${user.banned}, false) = false`))
    .orderBy(asc(user.name));
}

/** Every Regional Manager of a Region who is not disabled (several, one or none). */
export async function regionalManagersOf({ db }: MonitoringContext, regionId: number): Promise<AlertRecipient[]> {
  return db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(
      and(
        eq(userAccess.role, "regional_manager"),
        eq(userAccess.regionId, regionId),
        sql`coalesce(${user.banned}, false) = false`,
      ),
    )
    .orderBy(asc(user.name));
}

/**
 * Emails a recorded Alert to each recipient, one email each, and records
 * every delivery. A failed send is recorded and does not stop the others.
 */
export async function deliverAlert(
  ctx: MonitoringContext,
  alertId: number,
  recipients: AlertRecipient[],
  compose: (recipient: AlertRecipient) => EmailMessage,
): Promise<void> {
  for (const recipient of recipients) {
    let error: string | null = null;
    try {
      await ctx.email.send(compose(recipient));
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    await ctx.db
      .insert(alertRecipients)
      .values({
        alertId,
        userId: recipient.id,
        name: recipient.name,
        email: recipient.email,
        outcome: error ? "failed" : "sent",
        error,
      })
      .onConflictDoNothing();
  }
}
