import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import Cursor from "pg-cursor";

import type { MonitoringContext } from "./context";

const dialect = new PgDialect();

/** Rows fetched from the database per read. */
export const CURSOR_BATCH = 1_000;

/**
 * Streams the rows of a query from a database cursor, a batch at a time, so
 * an export never holds the whole table in memory. Raw `pg` rows: bigints
 * come back as strings; cast dates to text in the query. The pooled
 * connection is released when the rows are consumed or the consumer stops.
 */
export async function* cursorRows<Row>(ctx: MonitoringContext, query: SQL): AsyncGenerator<Row[]> {
  const { sql, params } = dialect.sqlToQuery(query);
  const client = await ctx.db.$client.connect();
  const cursor = client.query(new Cursor<Row>(sql, params));
  try {
    for (;;) {
      const rows = await cursor.read(CURSOR_BATCH);
      if (rows.length === 0) break;
      yield rows;
    }
  } finally {
    await cursor.close().catch(() => undefined);
    client.release();
  }
}
