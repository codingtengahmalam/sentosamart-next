import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { regions, stores, user, userAccess } from "@/lib/db/schema";

import type { ActingUser, MonitoringContext } from "./context";
import { NotFoundError, ValidationError } from "./errors";
import type { StoreStatus } from "./locations";

function requireAdmin(actor: ActingUser) {
  if (actor.role !== "admin") throw new NotFoundError();
}

function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue.message, String(issue.path[0] ?? ""));
  }
  return parsed.data;
}

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } })?.cause ?? error;
  return (cause as { code?: string })?.code === "23505";
}

const regionSchema = z.object({ name: z.string().trim().min(1, "Isi nama wilayah").max(80) });

export type AdminRegion = { id: number; name: string; storeCount: number };

/** Every Region with its number of Stores, by name. Admin only. */
export async function listRegionsForAdmin(ctx: MonitoringContext, actor: ActingUser): Promise<AdminRegion[]> {
  requireAdmin(actor);
  return ctx.db
    .select({ id: regions.id, name: regions.name, storeCount: count(stores.id) })
    .from(regions)
    .leftJoin(stores, eq(stores.regionId, regions.id))
    .groupBy(regions.id)
    .orderBy(asc(regions.name));
}

export async function createRegion(
  ctx: MonitoringContext,
  actor: ActingUser,
  input: { name: string },
): Promise<{ id: number }> {
  requireAdmin(actor);
  const { name } = validated(regionSchema, input);
  try {
    const [region] = await ctx.db.insert(regions).values({ name }).returning({ id: regions.id });
    return region;
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("Nama wilayah ini sudah ada", "name");
    throw error;
  }
}

export async function renameRegion(
  ctx: MonitoringContext,
  actor: ActingUser,
  regionId: number,
  input: { name: string },
): Promise<void> {
  requireAdmin(actor);
  const { name } = validated(regionSchema, input);
  try {
    const updated = await ctx.db
      .update(regions)
      .set({ name })
      .where(eq(regions.id, regionId))
      .returning({ id: regions.id });
    if (updated.length === 0) throw new NotFoundError();
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("Nama wilayah ini sudah ada", "name");
    throw error;
  }
}

export type AdminStore = {
  id: number;
  code: string;
  name: string;
  regionId: number;
  regionName: string;
  status: StoreStatus;
  storeSystemUrl: string;
  /** The token itself is write-only and never leaves the database. */
  hasAccessToken: boolean;
  /** Only a Not Connected Store may still move to another Region. */
  canChangeRegion: boolean;
  connectedAt: Date | null;
  deactivatedAt: Date | null;
};

/** Every Store with its Region and Store System address, by code. Admin only. */
export async function listStoresForAdmin(ctx: MonitoringContext, actor: ActingUser): Promise<AdminStore[]> {
  requireAdmin(actor);
  const rows = await ctx.db
    .select({
      id: stores.id,
      code: stores.code,
      name: stores.name,
      regionId: stores.regionId,
      regionName: regions.name,
      status: stores.status,
      storeSystemUrl: stores.storeSystemUrl,
      hasAccessToken: sql<boolean>`${stores.accessToken} <> ''`,
      connectedAt: stores.connectedAt,
      deactivatedAt: stores.deactivatedAt,
    })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .orderBy(asc(stores.code));
  return rows.map((row) => ({ ...row, canChangeRegion: row.status === "not_connected" }));
}

const storeSystemUrl = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Alamat sistem toko harus berupa URL http atau https");

const newStoreSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, "Kode toko 2–20 huruf, angka atau tanda hubung"),
  name: z.string().trim().min(1, "Isi nama toko").max(120),
  regionId: z.number().int(),
  storeSystemUrl,
  accessToken: z.string().trim().min(1, "Isi token akses sistem toko"),
});

async function requireRegion(ctx: MonitoringContext, regionId: number) {
  const [region] = await ctx.db.select({ id: regions.id }).from(regions).where(eq(regions.id, regionId));
  if (!region) throw new ValidationError("Pilih wilayah", "regionId");
}

/** Adds a Store. It stays a Not Connected Store until its first successful Pull. */
export async function addStore(
  ctx: MonitoringContext,
  actor: ActingUser,
  input: { code: string; name: string; regionId: number; storeSystemUrl: string; accessToken: string },
): Promise<{ id: number }> {
  requireAdmin(actor);
  const values = validated(newStoreSchema, input);
  await requireRegion(ctx, values.regionId);
  try {
    const [store] = await ctx.db
      .insert(stores)
      .values({ ...values, status: "not_connected" })
      .returning({ id: stores.id });
    return store;
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("Kode toko ini sudah dipakai", "code");
    throw error;
  }
}

const storeUpdateSchema = z.object({
  name: z.string().trim().min(1, "Isi nama toko").max(120),
  storeSystemUrl,
  accessToken: z.string().trim(),
});

async function requireStore(ctx: MonitoringContext, storeId: number) {
  const [store] = await ctx.db
    .select({ id: stores.id, status: stores.status })
    .from(stores)
    .where(eq(stores.id, storeId));
  if (!store) throw new NotFoundError();
  return store;
}

/**
 * Edits a Store's name, address and token. A blank token keeps the saved one,
 * so the form never needs to show it.
 */
export async function updateStore(
  ctx: MonitoringContext,
  actor: ActingUser,
  storeId: number,
  input: { name: string; storeSystemUrl: string; accessToken: string },
): Promise<void> {
  requireAdmin(actor);
  const values = validated(storeUpdateSchema, input);
  await requireStore(ctx, storeId);
  await ctx.db
    .update(stores)
    .set({
      name: values.name,
      storeSystemUrl: values.storeSystemUrl,
      ...(values.accessToken ? { accessToken: values.accessToken } : {}),
    })
    .where(eq(stores.id, storeId));
}

/**
 * Moves a Store to another Region, only while it is a Not Connected Store:
 * after its first successful Pull the Region is locked (ADR 0001).
 */
export async function changeStoreRegion(
  ctx: MonitoringContext,
  actor: ActingUser,
  storeId: number,
  regionId: number,
): Promise<void> {
  requireAdmin(actor);
  await requireStore(ctx, storeId);
  await requireRegion(ctx, regionId);
  const updated = await ctx.db
    .update(stores)
    .set({ regionId })
    .where(and(eq(stores.id, storeId), eq(stores.status, "not_connected")))
    .returning({ id: stores.id });
  if (updated.length === 0) {
    throw new ValidationError(
      "Wilayah hanya bisa diubah selama toko belum terhubung. Setelah tarikan pertama, wilayah terkunci.",
      "regionId",
    );
  }
}

/**
 * Deactivates a closed Store: it is no longer pulled, sends no Alerts, leaves
 * the connected percentage and live dashboards, and keeps its history.
 */
export async function deactivateStore(
  ctx: MonitoringContext,
  actor: ActingUser,
  storeId: number,
): Promise<void> {
  requireAdmin(actor);
  await requireStore(ctx, storeId);
  await ctx.db
    .update(stores)
    .set({ status: "deactivated", deactivatedAt: sql`now()` })
    .where(and(eq(stores.id, storeId), ne(stores.status, "deactivated")));
}

export type AdminHome = {
  stores: {
    /** Stores that are not Deactivated. */
    active: number;
    connected: number;
    notConnected: number;
    deactivated: number;
    /** connected ÷ active, 0 when there are no active Stores. */
    connectedShare: number;
  };
  /** Regions whose Stockout and Sales Drop Alerts reach nobody by email. */
  regionsWithoutRegionalManager: { id: number; name: string }[];
};

/** The Admin home ("Beranda"). */
export async function getAdminHome(ctx: MonitoringContext, actor: ActingUser): Promise<AdminHome> {
  requireAdmin(actor);
  const statusRows = await ctx.db
    .select({ status: stores.status, total: count() })
    .from(stores)
    .groupBy(stores.status);
  const byStatus = (status: StoreStatus) => statusRows.find((r) => r.status === status)?.total ?? 0;
  const connected = byStatus("connected");
  const notConnected = byStatus("not_connected");
  const active = connected + notConnected;

  const managed = ctx.db
    .select({ regionId: userAccess.regionId })
    .from(userAccess)
    .innerJoin(user, eq(user.id, userAccess.userId))
    .where(and(eq(userAccess.role, "regional_manager"), sql`coalesce(${user.banned}, false) = false`));
  const regionsWithoutRegionalManager = await ctx.db
    .select({ id: regions.id, name: regions.name })
    .from(regions)
    .where(sql`${regions.id} not in (${managed})`)
    .orderBy(asc(regions.name));

  return {
    stores: {
      active,
      connected,
      notConnected,
      deactivated: byStatus("deactivated"),
      connectedShare: active === 0 ? 0 : connected / active,
    },
    regionsWithoutRegionalManager,
  };
}
