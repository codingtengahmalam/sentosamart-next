import { integer, pgEnum, pgTable, text } from "drizzle-orm/pg-core";

export const regions = pgTable("regions", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

/** Glossary: Not Connected Store, (connected) Store, Deactivated Store. */
export const storeStatus = pgEnum("store_status", [
  "not_connected",
  "connected",
  "deactivated",
]);

export const stores = pgTable("stores", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  code: text().notNull().unique(),
  name: text().notNull(),
  regionId: integer()
    .notNull()
    .references(() => regions.id),
  status: storeStatus().notNull().default("not_connected"),
});

/** Product categories, as accepted in docs/design/README.md. */
export const productCategory = pgEnum("product_category", [
  "Sembako",
  "Minuman",
  "Makanan ringan",
  "Susu dan olahan",
  "Kebutuhan rumah",
  "Perawatan diri",
  "Lainnya",
]);

/** The catalog: filled by the seeder only, no CRUD screen. */
export const products = pgTable("products", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  code: text().notNull().unique(),
  name: text().notNull(),
  category: productCategory().notNull(),
});
