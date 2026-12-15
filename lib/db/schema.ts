import { sql } from "drizzle-orm";
import { check, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

export * from "./auth-schema";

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
  /** Base URL of the Store's own Store System (ADR 0002). */
  storeSystemUrl: text().notNull(),
  /** Write-only: sent to the Store System, never shown or returned after saving. */
  accessToken: text().notNull(),
  /** First successful Pull; from then on the Region is locked. */
  connectedAt: timestamp({ withTimezone: true }),
  deactivatedAt: timestamp({ withTimezone: true }),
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

/** The five roles of the spec. Each user has exactly one (lib/roles.ts). */
export const role = pgEnum("role", [
  "admin",
  "bi_lead",
  "bi_analyst",
  "regional_manager",
  "store_manager",
]);

/**
 * A user's role and Location Scope. The scope follows from the role: a
 * Regional Manager has exactly one Region, a Store Manager exactly one Store,
 * every other role sees all Stores.
 */
export const userAccess = pgTable(
  "user_access",
  {
    userId: text()
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    role: role().notNull(),
    regionId: integer().references(() => regions.id),
    storeId: integer().references(() => stores.id),
    lastVisitAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    check(
      "user_access_scope_matches_role",
      sql`((${t.role} = 'regional_manager') = (${t.regionId} is not null)) and ((${t.role} = 'store_manager') = (${t.storeId} is not null))`,
    ),
  ],
);
