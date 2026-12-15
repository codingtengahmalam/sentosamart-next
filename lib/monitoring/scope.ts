import { and, asc, eq, inArray, type SQL } from "drizzle-orm";

import { regions, stores } from "@/lib/db/schema";

import type { ActingUser, LocationScope, MonitoringContext } from "./context";
import { NotFoundError } from "./errors";
import type { StoreStatus } from "./locations";

export type VisibleStore = {
  id: number;
  code: string;
  name: string;
  regionId: number;
  regionName: string;
  status: StoreStatus;
};

/** The SQL condition on `stores` that keeps only the Stores of a Location Scope. */
export function storeScopeCondition(scope: LocationScope): SQL | undefined {
  switch (scope.kind) {
    case "all":
      return undefined;
    case "region":
      return eq(stores.regionId, scope.regionId);
    case "store":
      return eq(stores.id, scope.storeId);
  }
}

/**
 * The Stores the user's Location Scope allows, ordered by code, Deactivated
 * Stores included (their history stays in Reports). Every scoped read starts here.
 */
export async function listVisibleStores(
  { db }: MonitoringContext,
  user: ActingUser,
  options: { statuses?: StoreStatus[] } = {},
): Promise<VisibleStore[]> {
  return db
    .select({
      id: stores.id,
      code: stores.code,
      name: stores.name,
      regionId: stores.regionId,
      regionName: regions.name,
      status: stores.status,
    })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .where(
      and(
        storeScopeCondition(user.scope),
        options.statuses ? inArray(stores.status, options.statuses) : undefined,
      ),
    )
    .orderBy(asc(stores.code));
}

/** The ids of the Stores the user may see. */
export async function visibleStoreIds(
  ctx: MonitoringContext,
  user: ActingUser,
  options: { statuses?: StoreStatus[] } = {},
): Promise<number[]> {
  return (await listVisibleStores(ctx, user, options)).map((s) => s.id);
}

/** One Store, or NotFoundError when it is missing or outside the user's scope. */
export async function requireVisibleStore(
  ctx: MonitoringContext,
  user: ActingUser,
  storeId: number,
): Promise<VisibleStore> {
  if (!Number.isSafeInteger(storeId)) throw new NotFoundError();
  const [store] = await ctx.db
    .select({
      id: stores.id,
      code: stores.code,
      name: stores.name,
      regionId: stores.regionId,
      regionName: regions.name,
      status: stores.status,
    })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .where(and(eq(stores.id, storeId), storeScopeCondition(user.scope)));
  if (!store) throw new NotFoundError();
  return store;
}

/**
 * One Region, or NotFoundError when it is missing or the user may not see the
 * whole Region (a Store Manager sees one Store, not its Region).
 */
export async function requireVisibleRegion(
  { db }: MonitoringContext,
  user: ActingUser,
  regionId: number,
): Promise<{ id: number; name: string }> {
  if (!Number.isSafeInteger(regionId)) throw new NotFoundError();
  const allowed =
    user.scope.kind === "all" || (user.scope.kind === "region" && user.scope.regionId === regionId);
  if (!allowed) throw new NotFoundError();
  const [region] = await db
    .select({ id: regions.id, name: regions.name })
    .from(regions)
    .where(eq(regions.id, regionId));
  if (!region) throw new NotFoundError();
  return region;
}
