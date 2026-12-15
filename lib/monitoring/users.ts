import { APIError } from "better-auth/api";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { regions, session, stores, user, userAccess } from "@/lib/db/schema";
import { renderEmail } from "@/lib/email/layout";
import { ROLE_LABELS, type Role } from "@/lib/roles";

import type { ActingUser, LocationScope, MonitoringContext } from "./context";
import { NotFoundError, ValidationError } from "./errors";

export type UserAccessInput = {
  role: Role;
  /** Required for a Regional Manager; ignored for other roles. */
  regionId?: number | null;
  /** Required for a Store Manager; ignored for other roles. */
  storeId?: number | null;
};

export type NewUserInput = UserAccessInput & { name: string; email: string };

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  role: Role;
  scope: LocationScope & { label: string };
  disabled: boolean;
  lastVisitAt: Date | null;
};

const ALL_STORES_LABEL = "Semua lokasi";

function requireAdmin(actor: ActingUser) {
  // Refused like a missing page: only the Admin manages users (spec #1).
  if (actor.role !== "admin") throw new NotFoundError();
}

function toScope(
  role: Role,
  regionId: number | null,
  storeId: number | null,
): LocationScope {
  if (role === "regional_manager" && regionId !== null) return { kind: "region", regionId };
  if (role === "store_manager" && storeId !== null) return { kind: "store", storeId };
  return { kind: "all" };
}

/**
 * The Region and Store columns a role may have: a Regional Manager keeps only
 * the Region, a Store Manager only the Store, every other role neither.
 */
async function accessColumns(
  { db }: MonitoringContext,
  input: UserAccessInput,
): Promise<{ regionId: number | null; storeId: number | null }> {
  if (input.role === "regional_manager") {
    const id = input.regionId ?? null;
    const [region] =
      id === null ? [] : await db.select({ id: regions.id }).from(regions).where(eq(regions.id, id));
    if (!region) throw new ValidationError("Pilih wilayah untuk regional manager", "regionId");
    return { regionId: region.id, storeId: null };
  }
  if (input.role === "store_manager") {
    const id = input.storeId ?? null;
    const [store] =
      id === null ? [] : await db.select({ id: stores.id }).from(stores).where(eq(stores.id, id));
    if (!store) throw new ValidationError("Pilih toko untuk store manager", "storeId");
    return { regionId: null, storeId: store.id };
  }
  return { regionId: null, storeId: null };
}

const newUserSchema = z.object({
  name: z.string().trim().min(1, "Isi nama"),
  email: z.email("Email tidak valid").trim().toLowerCase(),
});

/**
 * Creates a user with a role and Location Scope, without any email. The
 * seeder uses it directly; Admins go through `createUser`.
 */
export async function provisionUser(
  ctx: MonitoringContext,
  input: NewUserInput & { password?: string },
): Promise<{ id: string }> {
  const parsed = newUserSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue.message, String(issue.path[0]));
  }
  const { name, email } = parsed.data;
  const columns = await accessColumns(ctx, input);

  const [existing] = await ctx.db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (existing) throw new ValidationError("Email ini sudah dipakai user lain", "email");

  const created = await ctx.auth.api.createUser({
    body: { name, email, password: input.password },
  });
  try {
    await ctx.db.insert(userAccess).values({ userId: created.user.id, role: input.role, ...columns });
  } catch (error) {
    await ctx.db.delete(user).where(eq(user.id, created.user.id));
    throw error;
  }
  return { id: created.user.id };
}

/**
 * An Admin creates a user, who then receives the set-password email. Nobody,
 * the Admin included, ever knows the user's password.
 */
export async function createUser(
  ctx: MonitoringContext,
  actor: ActingUser,
  input: NewUserInput,
): Promise<{ id: string; setPasswordEmailSent: boolean }> {
  requireAdmin(actor);
  const { id } = await provisionUser(ctx, input);
  try {
    await sendSetPasswordEmail(ctx, id);
    return { id, setPasswordEmailSent: true };
  } catch (error) {
    // The user exists; the Admin can send the email again from the users page.
    console.error("Set-password email failed", error);
    return { id, setPasswordEmailSent: false };
  }
}

/** Sends the set-password email again, e.g. when the first one failed or expired. */
export async function resendSetPasswordEmail(
  ctx: MonitoringContext,
  actor: ActingUser,
  userId: string,
): Promise<void> {
  requireAdmin(actor);
  await sendSetPasswordEmail(ctx, userId);
}

/** A new set-password token for a user, issued through Better Auth's reset flow. */
async function issueSetPasswordToken(ctx: MonitoringContext, target: UserSummary): Promise<string> {
  ctx.setPasswordTokens.delete(target.id);
  await ctx.auth.api.requestPasswordReset({ body: { email: target.email } });
  const token = ctx.setPasswordTokens.get(target.id);
  ctx.setPasswordTokens.delete(target.id);
  if (!token) throw new Error("No set-password token was issued");
  return token;
}

/** The set-password email (board 12 layout) with a fresh link. Throws when it is not sent. */
async function sendSetPasswordEmail(ctx: MonitoringContext, userId: string): Promise<void> {
  const target = await findUser(ctx, userId);
  const token = await issueSetPasswordToken(ctx, target);
  const link = new URL("/set-password", ctx.appUrl);
  link.searchParams.set("token", token);
  await ctx.email.send(
    renderEmail({
      to: [target.email],
      subject: "Atur kata sandi akun Sentosa Mart",
      badge: { label: "Akun baru", tone: "brand" },
      title: "Atur kata sandi akun kamu",
      intro: `Halo ${target.name}, Admin sudah membuatkan akun Sentosa Mart Back office untukmu. Atur kata sandimu sendiri lewat tombol di bawah.`,
      rows: [
        { label: "Email", value: target.email },
        { label: "Peran", value: ROLE_LABELS[target.role] },
        { label: "Cakupan", value: target.scope.label },
      ],
      action: { label: "Atur kata sandi", href: link.toString() },
      footnote: "Tautan ini berlaku 3 hari. Jika sudah kedaluwarsa, minta Admin mengirim ulang.",
    }),
  );
}

/** Sets the password from a set-password link. */
export async function setPassword(
  ctx: MonitoringContext,
  { token, newPassword }: { token: string; newPassword: string },
): Promise<{ ok: true } | { ok: false; reason: "invalid-link" | "too-short" }> {
  if (newPassword.length < 8) return { ok: false, reason: "too-short" };
  try {
    await ctx.auth.api.resetPassword({ body: { token, newPassword } });
    return { ok: true };
  } catch (error) {
    if (error instanceof APIError) return { ok: false, reason: "invalid-link" };
    throw error;
  }
}

/**
 * Logs in with email and password. Pass the request headers in the app so the
 * session cookie is set. A disabled user is told so only after a correct password.
 */
export async function logIn(
  ctx: MonitoringContext,
  { email, password }: { email: string; password: string },
  headers?: Headers,
): Promise<{ ok: true; user: ActingUser } | { ok: false; reason: "invalid" | "disabled" }> {
  let result;
  try {
    result = await ctx.auth.api.signInEmail({
      body: { email: email.trim().toLowerCase(), password },
      headers,
    });
  } catch (error) {
    if (error instanceof APIError) {
      return { ok: false, reason: error.body?.code === "BANNED_USER" ? "disabled" : "invalid" };
    }
    throw error;
  }
  const acting = await getActingUser(ctx, result.user.id);
  if (!acting) {
    await ctx.db.delete(session).where(eq(session.token, result.token));
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, user: acting };
}

/** The signed-in user of a request, or null when there is no valid session. */
export async function getSessionUser(
  ctx: MonitoringContext,
  headers: Headers,
): Promise<ActingUser | null> {
  const current = await ctx.auth.api.getSession({ headers });
  if (!current) return null;
  return getActingUser(ctx, current.user.id);
}

/** Ends the request's session. */
export async function logOut(ctx: MonitoringContext, headers: Headers): Promise<void> {
  await ctx.auth.api.signOut({ headers });
}

/** A user with their role and Location Scope, or null when unknown or disabled. */
export async function getActingUser(
  { db }: MonitoringContext,
  userId: string,
): Promise<ActingUser | null> {
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      banned: user.banned,
      role: userAccess.role,
      regionId: userAccess.regionId,
      storeId: userAccess.storeId,
    })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(eq(user.id, userId));
  if (!row || row.banned) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    scope: toScope(row.role, row.regionId, row.storeId),
  };
}

const summaryColumns = {
  id: user.id,
  name: user.name,
  email: user.email,
  banned: user.banned,
  role: userAccess.role,
  regionId: userAccess.regionId,
  regionName: regions.name,
  storeId: userAccess.storeId,
  storeName: stores.name,
  lastVisitAt: userAccess.lastVisitAt,
};

type SummaryRow = {
  id: string;
  name: string;
  email: string;
  banned: boolean | null;
  role: Role;
  regionId: number | null;
  regionName: string | null;
  storeId: number | null;
  storeName: string | null;
  lastVisitAt: Date | null;
};

function toSummary(row: SummaryRow): UserSummary {
  const scope = toScope(row.role, row.regionId, row.storeId);
  const label =
    scope.kind === "region"
      ? (row.regionName ?? "")
      : scope.kind === "store"
        ? (row.storeName ?? "")
        : ALL_STORES_LABEL;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    scope: { ...scope, label },
    disabled: Boolean(row.banned),
    lastVisitAt: row.lastVisitAt,
  };
}

function summaryQuery({ db }: MonitoringContext) {
  return db
    .select(summaryColumns)
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .leftJoin(regions, eq(regions.id, userAccess.regionId))
    .leftJoin(stores, eq(stores.id, userAccess.storeId));
}

async function findUser(ctx: MonitoringContext, userId: string): Promise<UserSummary> {
  const [row] = await summaryQuery(ctx).where(eq(user.id, userId));
  if (!row) throw new NotFoundError();
  return toSummary(row);
}

/** Every user with role, scope, status and last visit, by name. Admin only. */
export async function listUsers(ctx: MonitoringContext, actor: ActingUser): Promise<UserSummary[]> {
  requireAdmin(actor);
  const rows = await summaryQuery(ctx).orderBy(asc(user.name), asc(user.email));
  return rows.map(toSummary);
}

/** One user for the edit panel. Admin only. */
export async function getUser(
  ctx: MonitoringContext,
  actor: ActingUser,
  userId: string,
): Promise<UserSummary> {
  requireAdmin(actor);
  return findUser(ctx, userId);
}

/**
 * Changes a user's role and Location Scope. Any scope the new role cannot
 * have is cleared. An Admin cannot change their own role.
 */
export async function changeUserAccess(
  ctx: MonitoringContext,
  actor: ActingUser,
  userId: string,
  input: UserAccessInput,
): Promise<void> {
  requireAdmin(actor);
  await findUser(ctx, userId);
  if (userId === actor.id && input.role !== actor.role) {
    throw new ValidationError("Kamu tidak bisa mengubah peranmu sendiri", "role");
  }
  const columns = await accessColumns(ctx, input);
  await ctx.db
    .update(userAccess)
    .set({ role: input.role, ...columns })
    .where(eq(userAccess.userId, userId));
}

/** "Cabut akses": the user can no longer log in and their sessions end. */
export async function disableUser(
  ctx: MonitoringContext,
  actor: ActingUser,
  userId: string,
): Promise<void> {
  requireAdmin(actor);
  await findUser(ctx, userId);
  if (userId === actor.id) {
    throw new ValidationError("Kamu tidak bisa mencabut aksesmu sendiri");
  }
  await ctx.db.transaction(async (tx) => {
    await tx.update(user).set({ banned: true }).where(eq(user.id, userId));
    await tx.delete(session).where(eq(session.userId, userId));
  });
}

/** Gives a disabled user their access back. */
export async function enableUser(
  ctx: MonitoringContext,
  actor: ActingUser,
  userId: string,
): Promise<void> {
  requireAdmin(actor);
  await findUser(ctx, userId);
  await ctx.db
    .update(user)
    .set({ banned: false, banReason: null, banExpires: null })
    .where(eq(user.id, userId));
}

/** Records a visit, keeping the latest one per user. */
export async function recordVisit(
  { db }: MonitoringContext,
  userId: string,
  visitTime: Date,
): Promise<void> {
  await db
    .update(userAccess)
    .set({
      lastVisitAt: sql`greatest(coalesce(${userAccess.lastVisitAt}, ${visitTime}), ${visitTime})`,
    })
    .where(and(eq(userAccess.userId, userId)));
}

/** Users of a role, e.g. every BI Lead for a Late Store Alert. Disabled users are left out. */
export async function listActiveUsersByRole(
  { db }: MonitoringContext,
  role: Role,
): Promise<{ id: string; name: string; email: string; regionId: number | null; storeId: number | null }[]> {
  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      regionId: userAccess.regionId,
      storeId: userAccess.storeId,
    })
    .from(user)
    .innerJoin(userAccess, eq(userAccess.userId, user.id))
    .where(and(eq(userAccess.role, role), sql`coalesce(${user.banned}, false) = false`))
    .orderBy(asc(user.name));
}
