import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";

import { outbox, simulator, testDb } from "./context";

// Every test starts from an empty database. Tests seed what they need.
beforeEach(async () => {
  const result = await testDb.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (result.rows.length === 0) return;
  const tables = result.rows.map((r) => `"${r.tablename}"`).join(", ");
  await testDb.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
  outbox.clear();
  simulator.scenarios.reset();
});

afterAll(async () => {
  await testDb.$client.end();
});
