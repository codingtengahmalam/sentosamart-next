import "server-only";

import { createDb, type Db } from "./client";

export type { Db } from "./client";

const globalForDb = globalThis as unknown as { db?: Db };

/**
 * The app's single database client, created on first use (not at import, so
 * `next build` needs no DATABASE_URL). Server-only; survives dev HMR.
 */
export function appDb(): Db {
  if (!globalForDb.db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy env.example to .env.local.");
    globalForDb.db = createDb(url);
  }
  return globalForDb.db;
}
