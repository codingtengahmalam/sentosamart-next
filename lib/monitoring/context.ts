import type { Db } from "@/lib/db/client";

/**
 * Everything the service layer depends on, passed in explicitly so tests can
 * swap each part. Later tickets add the email sender and the Store System client.
 */
export type MonitoringContext = {
  db: Db;
};

/**
 * The moment an action treats as "now" (glossary: Reference Time).
 * Actions take it as a parameter and never read the clock themselves.
 */
export type ReferenceTime = Date;

/**
 * The user a read is performed for. Reads apply this user's Location Scope.
 *
 * Stub until login, roles and Location Scope exist (ticket #4): every acting
 * user currently sees all Stores.
 */
export type ActingUser = {
  scope: { kind: "all" };
};

/** Stand-in acting user for pages built before login exists. */
export const STUB_ALL_STORES_USER: ActingUser = { scope: { kind: "all" } };
