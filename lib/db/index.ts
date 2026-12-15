import "server-only";

import { createDb, type Db } from "./client";

export type { Db } from "./client";

const globalForDb = globalThis as unknown as { db?: Db };

function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy env.example to .env.local.");
  }
  return url;
}

/** The app's single database client. Server-only; survives dev HMR. */
export const db: Db = globalForDb.db ?? createDb(requireDatabaseUrl());

if (process.env.NODE_ENV !== "production") globalForDb.db = db;
