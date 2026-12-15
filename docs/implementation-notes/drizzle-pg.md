# Drizzle ORM + node-postgres

Versions (npm, 2026-12-16): `drizzle-orm@0.45.4` (latest; 1.0 is still `rc`/`beta` — don't use), `drizzle-kit@0.31.11`, `pg@8.23.1`, `@types/pg@8.23.1`, `pg-cursor@2.22.1`, `@types/pg-cursor@2.7.2`.
Install: `bun add drizzle-orm pg pg-cursor` and `bun add -d drizzle-kit @types/pg @types/pg-cursor @next/env`.
Everything below was run against Postgres 17 in Docker with these versions.

## Client module (one per app)
```ts
// lib/db/index.ts
import 'server-only'                     // omit in files tests/scripts import directly, or keep server-only only in the DAL
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

const globalForDb = globalThis as unknown as { pool?: Pool }
const pool = globalForDb.pool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
if (process.env.NODE_ENV !== 'production') globalForDb.pool = pool   // survive HMR in dev
export const db = drizzle({ client: pool, schema, casing: 'snake_case' })
export type Db = typeof db
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
```
- Make the service layer accept `db` (or create it from a URL via a factory) so tests can point it at the per-worktree test DB. Note `server-only` throws when imported outside a React Server environment — in Vitest, alias it to an empty module (see testing.md).
- `db.$client` is the Pool (needed for pg-cursor and `pool.end()` in tests).
- `casing: 'snake_case'` → TS keys camelCase, columns snake_case automatically. Must be set in BOTH `drizzle()` and `drizzle.config.ts`.

## Schema
```ts
import { pgTable, pgEnum, integer, text, bigint, numeric, timestamp, date, boolean, primaryKey, index, uniqueIndex } from 'drizzle-orm/pg-core'
export const storeStatus = pgEnum('store_status', ['not_connected', 'connected', 'deactivated'])
export const stores = pgTable('stores', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  code: text().notNull().unique(),
  regionId: integer().notNull().references(() => regions.id),
  status: storeStatus().notNull().default('not_connected'),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
export const saleLines = pgTable('sale_lines', {
  storeId: integer().notNull().references(() => stores.id),
  txnNo: text().notNull(),
  lineNo: integer().notNull(),
  soldAt: timestamp({ withTimezone: true }).notNull(),
  netAmount: bigint({ mode: 'number' }).notNull(),     // Rupiah integer; mode 'number' safe < 2^53
  qty: numeric({ precision: 12, scale: 3 }).notNull(), // returns string
  businessDay: date().notNull(),                       // returns 'YYYY-MM-DD' string (mode 'string' default)
}, (t) => [
  primaryKey({ columns: [t.storeId, t.txnNo, t.lineNo] }),
  index().on(t.storeId, t.soldAt),
])
```
- Third arg returns an **array** (object-return form is deprecated).
- Always `timestamp({ withTimezone: true })` (timestamptz). Store instants in UTC; derive WIB Business Day with `(sold_at AT TIME ZONE 'Asia/Jakarta')::date` or store a `business_day` column computed in code at insert.
- Relations (`relations()` from drizzle-orm) are only needed for `db.query.*` relational API; plain `select/join` doesn't need them.

## drizzle.config.ts + migrations workflow
```ts
import { defineConfig } from 'drizzle-kit'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
export default defineConfig({
  dialect: 'postgresql', schema: './lib/db/schema.ts', out: './drizzle',
  casing: 'snake_case', dbCredentials: { url: process.env.DATABASE_URL! },
})
```
- `bunx drizzle-kit generate --name <slug>` → `drizzle/0000_<slug>.sql` + `drizzle/meta/_journal.json` + snapshot. Commit all of it. Review SQL.
- Apply: `bunx drizzle-kit migrate` (dev) or programmatically (prod/tests):
  ```ts
  import { migrate } from 'drizzle-orm/node-postgres/migrator'
  await migrate(db, { migrationsFolder: './drizzle' })   // tracks in drizzle.__drizzle_migrations
  ```
- `drizzle-kit push` = no migration file; fine for experiments only — don't mix with migrate on the same DB.
- Custom SQL (e.g. extension, trigger): `bunx drizzle-kit generate --custom --name x` creates an empty file to fill.
- Parallel worktrees each generating `0005_*` will conflict in `_journal.json` → regenerate after rebase (delete your migration + snapshot, re-run generate).
- Prod Docker: `drizzle/` is not traced by Next standalone; COPY it and run migrate via a small script (`node scripts/migrate.mjs`) before `server.js`.

## Transactions
```ts
await db.transaction(async (tx) => {
  await tx.insert(...)
  if (bad) tx.rollback()          // throws DrizzleQueryError-ish "Rollback"; the outer promise rejects
}, { isolationLevel: 'read committed' })   // also accessMode, deferrable
```
- Nested `tx.transaction()` = savepoint.
- Pass `tx` into service functions typed as `Db | Tx` (shared base `PgDatabase`); simplest: type param as `typeof db` and pass `tx` (structurally compatible for queries).
- Don't hold a transaction open across HTTP calls to the Store System; fetch first, then write in a tx.

## Upsert
```ts
// idempotent sale lines
await db.insert(saleLines).values(rows).onConflictDoNothing({ target: [saleLines.storeId, saleLines.txnNo, saleLines.lineNo] })
// or update with excluded
await db.insert(saleLines).values(rows).onConflictDoUpdate({
  target: [saleLines.storeId, saleLines.txnNo, saleLines.lineNo],
  set: { netAmount: sql`excluded.net_amount`, qty: sql`excluded.qty` },   // DB column names in excluded.*
  // setWhere: sql`...`   (the old `where` is deprecated → use targetWhere / setWhere)
})
```
- Target must match a unique index/PK exactly. Partial unique index → `targetWhere`.
- Batch inserts: Postgres caps 65,535 bind params per statement → chunk (e.g. 1,000 rows × 7 cols). 90-day first Pull ≈ 9 stores × 90 × 200 × 3 ≈ 54k lines/store → chunk.
- "Insert alert once" pattern: unique index on the occurrence key + `onConflictDoNothing().returning({ id })` → send email only if a row came back.

## Raw SQL
```ts
import { sql } from 'drizzle-orm'
const r = await db.execute(sql`select ${stores.code} from ${stores} where ${stores.id} = ${id}`) // r.rows
db.select({ total: sql<string>`coalesce(sum(${saleLines.netAmount}),0)` })          // sum(bigint) → numeric → STRING
sql`...`.mapWith(Number)   // coerce in drizzle select
sql.raw('...')             // unescaped, only for trusted identifiers
sql.join(parts, sql`, `)
```
- Aggregates come back as strings (`sum`, `count(*)` is bigint → string). Use `.mapWith(Number)` or `count()` helper from drizzle-orm (`import { count, sum } from 'drizzle-orm'`; `sum()` still returns string).
- `TRUNCATE ... RESTART IDENTITY CASCADE` via `db.execute(sql\`...\`)`.

## Cursor streaming with pg-cursor (no built-in streaming for node-postgres in drizzle)
```ts
import Cursor from 'pg-cursor'
const q = db.select({ code: products.code, day: sql<string>`${saleLines.businessDay}::text`.as('day') })
  .from(saleLines).innerJoin(...).where(...).orderBy(...).toSQL()           // { sql, params }
const client = await db.$client.connect()
try {
  const cur = client.query(new Cursor(q.sql, q.params as unknown[]))
  for (;;) {
    const rows = await cur.read(1000)
    if (rows.length === 0) break
    yield* rows                                        // inside an async generator
  }
  await cur.close()
} finally { client.release() }                       // ALWAYS release, also when the HTTP client aborts
```
Verified pitfalls:
- `toSQL()` **drops your select-object keys for plain columns**: `select({ lineNo: saleLines.lineNo })` emits `select "line_no"` → rows have snake_case DB names. Only `sql\`...\`.as('alias')` fields keep aliases. So either alias everything with `.as()` or map snake_case yourself.
- No drizzle type mapping on cursor rows; raw `pg` parsers apply: `bigint`/`numeric`/`count` → **string**; `timestamptz` → Date; **`date` → JS Date at local midnight of the server TZ** (on a WIB machine `2026-12-16` became `2026-12-15T17:00:00Z`). Cast dates to `::text` in SQL (or pass `types` to the Cursor config).
- A cursor holds a pool client for the whole export; keep pool `max` > concurrent exports + normal traffic. Read in batches; if consumer is slow, the `for` loop naturally applies backpressure when used from a ReadableStream `pull()`.
- Cursors work outside an explicit transaction in pg (portal per query), fine for read-only exports.
