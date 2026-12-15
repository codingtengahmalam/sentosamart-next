import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

/**
 * Creates a Drizzle client on its own connection pool.
 *
 * The app uses the singleton in `lib/db/index.ts`; tests and scripts call this
 * directly with their own database URL.
 */
export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: 10 });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
