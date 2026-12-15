import { asc } from "drizzle-orm";

import { regions, stores } from "@/lib/db/schema";

import type { ActingUser, MonitoringContext } from "./context";

export type StoreStatus = (typeof stores.$inferSelect)["status"];

export type RegionWithStores = {
  id: number;
  name: string;
  stores: { id: number; code: string; name: string; status: StoreStatus }[];
};

/** Regions with their Stores, ordered by name and code, within the user's Location Scope. */
export async function listRegionsWithStores(
  { db }: MonitoringContext,
  // Every acting user sees all Stores until Location Scope exists (ticket #4).
  _user: ActingUser,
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
    .orderBy(asc(stores.code));

  return regionRows.map((region) => ({
    ...region,
    stores: storeRows
      .filter((s) => s.regionId === region.id)
      .map(({ regionId: _, ...store }) => store),
  }));
}
