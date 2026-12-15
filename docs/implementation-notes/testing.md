# Testing: Vitest + real PostgreSQL in Docker

Versions: `vitest@5.1.2` (Vite 8.4 under it). Vitest 5 needs Node `^22.12 || ^24 || >=26` (Node 26 OK) and peer `@types/node >=22` — repo has `@types/node ^20`; bump it to avoid peer warnings/type gaps.
The pattern below (globalSetup → create per-worktree DB → migrate → `provide`/`inject` URL; truncate per test; tsconfig paths; `server-only` alias) was run end to end in a scratch project against Postgres 17.

## Run with bun — but NOT `bun test`
- `bun test` is **Bun's own test runner**, not Vitest. Use a script: `"test": "vitest run"`, `"test:watch": "vitest"`, then `bun run test`.
- `node_modules/.bin/vitest` has a `#!/usr/bin/env node` shebang, so `bun run test` executes Vitest on Node 26 (good: pg, Playwright behave as in prod). Don't add `--bun`.

## Postgres in Docker (shared by all worktrees)
- **Host port 5432 is already taken on the dev machine (another Postgres container is running)**, so map to a different port, e.g. `54329`.
- Pin the compose project name so every worktree's `docker compose up -d` refers to the SAME container instead of each worktree creating its own (default project name = directory name → port clash):
```yaml
# compose.yaml (dev)
name: sentosamart
services:
  db:
    image: postgres:17-alpine
    environment: { POSTGRES_USER: postgres, POSTGRES_PASSWORD: postgres, POSTGRES_DB: sentosamart }
    ports: ["54329:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"], interval: 2s, retries: 30 }
volumes: { pgdata: {} }
```
- `.env.local`: `DATABASE_URL=postgres://postgres:postgres@localhost:54329/sentosamart_<worktree>` for dev; tests use their own DB (below). Dev DB per worktree is also a good idea (same derivation).

## Per-worktree test database (no collisions between concurrent worktrees)
- One server, many databases. DB name derived from the worktree path: `sm_test_<basename-slug>_<sha1(cwd)[:8]>`, overridable by `TEST_DB_NAME`. Postgres identifiers max 63 chars → slice the slug.
- globalSetup drops + recreates it (`DROP DATABASE IF EXISTS "x" WITH (FORCE)`; FORCE needs PG13+), runs drizzle migrations, then `project.provide('databaseUrl', url)`.
```ts
// test/global-setup.ts
import { Client } from 'pg'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import type { TestProject } from 'vitest/node'

export default async function setup(project: TestProject) {
  const root = process.cwd()
  const slug = path.basename(root).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)
  const dbName = process.env.TEST_DB_NAME ?? `sm_test_${slug}_${createHash('sha1').update(root).digest('hex').slice(0, 8)}`
  const adminUrl = process.env.TEST_ADMIN_URL ?? 'postgres://postgres:postgres@localhost:54329/postgres'
  const admin = new Client({ connectionString: adminUrl }); await admin.connect()
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
  await admin.query(`CREATE DATABASE "${dbName}"`)
  await admin.end()
  const url = new URL(adminUrl); url.pathname = `/${dbName}`
  const c = new Client({ connectionString: url.toString() }); await c.connect()
  await migrate(drizzle({ client: c }), { migrationsFolder: path.join(root, 'drizzle') })
  await c.end()
  project.provide('databaseUrl', url.toString())
  // optional teardown: return async () => { drop db }
}
declare module 'vitest' { export interface ProvidedContext { databaseUrl: string } }
```
- In tests: `import { inject } from 'vitest'; const db = makeDb(inject('databaseUrl'))`. So the service layer must accept an injected `db` (factory or module-level setter) rather than only reading `process.env.DATABASE_URL` at import. Alternative: set `process.env.DATABASE_URL = inject('databaseUrl')` in a `setupFiles` file before the db module is imported (setupFiles run before each test file's imports).
- Give a helpful error if Postgres isn't up: catch `ECONNREFUSED` in globalSetup and print "run `docker compose up -d db`".

## vitest.config.ts
```ts
import { defineConfig } from 'vitest/config'
import path from 'node:path'
export default defineConfig({
  resolve: {
    tsconfigPaths: true,                                   // Vite 8 native; resolves '@/*' (no vite-tsconfig-paths plugin needed)
    alias: { 'server-only': path.resolve(__dirname, 'test/stubs/server-only.ts') }, // file: `export {}`
  },
  test: {
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,        // all files share ONE db per worktree → run files serially
    testTimeout: 20_000, hookTimeout: 60_000,
    include: ['**/*.test.ts'], exclude: ['node_modules', '.next', '.claude/**'],
  },
})
```
- `import 'server-only'` throws under Vitest (no `react-server` condition) → alias to an empty stub (verified). Don't import `next/headers` etc. in the service layer; keep Next-specific glue in actions/route handlers.
- Vitest 5: `poolOptions` is gone; use top-level `maxWorkers`, `isolate`, `fileParallelism`. `projects` replaces workspaces.
- Exclude `.claude/**` (agent worktrees live inside the repo dir) from `include`, or Vitest in the main checkout will pick up other worktrees' test files.
- `NODE_ENV=test`: Next's env loading skips `.env.local`; tests shouldn't depend on `.env*` anyway — pass the URL via inject.

## Isolation: truncate between tests (recommended)
```ts
// test/setup.ts
import { beforeEach, afterAll } from 'vitest'
beforeEach(async () => {
  await db.execute(sql.raw(`TRUNCATE ${TABLES.map(t => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`))
  outbox.clear()
})
afterAll(async () => { await db.$client.end() })
```
- Derive table list once: `select tablename from pg_tables where schemaname='public'` minus nothing (drizzle's journal is in schema `drizzle`, so it survives). One TRUNCATE statement for all tables is fast (~ms).
- Re-seed what a test needs via fixtures/builders (`seedLocations(db)`), not a global seed, so "run twice = same result".
- Why not transaction-rollback: the code under test opens its own `db.transaction()`s, uses a Pool (many connections), and pg-cursor checks out separate clients — a wrapping outer transaction doesn't see/contain those. Truncation is simpler and correct.
- Faking: email → in-memory outbox behind the single `sendEmail` function (inject or `vi.mock`). Store System → simulator in-process (same interface as HTTP client). No clock faking: pass Reference Time explicitly.

## Scripts
```json
"db:up": "docker compose up -d db",
"db:generate": "drizzle-kit generate",
"db:migrate": "drizzle-kit migrate",
"db:seed": "bun scripts/seed.ts",                 // or: node scripts/seed.ts (Node 26 strips types natively, no flag)
"test": "vitest run",
"test:watch": "vitest"
```
- Node 26 runs `.ts` natively (type stripping) — but path aliases `@/` are NOT resolved by Node; seed/migrate scripts should use relative imports, or run them with `bun scripts/seed.ts` (bun resolves tsconfig paths).
