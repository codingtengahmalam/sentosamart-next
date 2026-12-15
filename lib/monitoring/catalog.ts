import { asc } from "drizzle-orm";

import { products } from "@/lib/db/schema";

import type { ActingUser, MonitoringContext } from "./context";

export type ProductCategory = (typeof products.$inferSelect)["category"];

export type CatalogProduct = {
  id: number;
  code: string;
  name: string;
  category: ProductCategory;
};

/** The whole product catalog, ordered by product code. Every role may read it. */
export async function listCatalogProducts(
  { db }: MonitoringContext,
  _user: ActingUser,
): Promise<CatalogProduct[]> {
  return db
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      category: products.category,
    })
    .from(products)
    .orderBy(asc(products.code));
}
