import { asc } from "drizzle-orm";

import { regions, stores } from "@/lib/db/schema";

import type { ActingUser, MonitoringContext } from "./context";
import { storeScopeCondition } from "./scope";

export type StoreStatus = (typeof stores.$inferSelect)["status"];

export type RegionWithStores = {
  id: number;
  name: string;
  stores: { id: number; code: string; name: string; status: StoreStatus }[];
};

/**
 * Regions with their Stores, ordered by name and code, within the user's
 * Location Scope. With every Store in scope, empty Regions are listed too.
 */
export async function listRegionsWithStores(
  { db }: MonitoringContext,
  user: ActingUser,
): Promise<RegionWithStores[]> {
  const regionRows = await db
    .select({ id: regions.id, name: regions.name })
    .from(regions)
    .orderBy(asc(regions.name));
  const storeRows = await db
    .select({
      id: stores.id,
      code: stores.code,
      name: stores.name,
      status: stores.status,
      regionId: stores.regionId,
    })
    .from(stores)
    .where(storeScopeCondition(user.scope))
    .orderBy(asc(stores.code));

  const regionIds = new Set(storeRows.map((s) => s.regionId));
  return regionRows
    .filter((region) => user.scope.kind === "all" || regionIds.has(region.id))
    .map((region) => ({
    ...region,
    stores: storeRows
      .filter((s) => s.regionId === region.id)
      .map(({ regionId: _, ...store }) => store),
  }));
}
