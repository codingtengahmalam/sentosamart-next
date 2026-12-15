# Monitoring service layer

Every screen, route handler, server action and control-page button is a thin
caller of a function in this folder. Business rules live here, not in `app/`.

## Conventions

- **Context first.** Every function takes a `MonitoringContext` (`context.ts`) as
  its first argument: `{ db }` today; later the email sender and Store System
  client join it. Never import `@/lib/db` (the app singleton) in this folder —
  callers pass it in, tests pass the test database.
- **Actions take an explicit Reference Time.** Anything time-based (Pulls,
  late-store check, Scheduled Report runs) receives `referenceTime: ReferenceTime`
  as a parameter and never calls `new Date()` / `Date.now()` itself.
  Shape: `pullSales(ctx, { storeId }, referenceTime)`.
- **Reads take the acting user.** Every read takes `user: ActingUser` and returns
  only what that user's Location Scope allows; out of scope is answered exactly
  like a missing record (not found). Until ticket #4, `ActingUser` is a stub that
  sees all Stores (`STUB_ALL_STORES_USER`); prefix it `_user` where not yet used.
  Shape: `listRegionsWithStores(ctx, user)`.
- **No Next.js imports** (`next/*`, `server-only`, cookies, headers) here, so the
  layer runs under Vitest and in scripts. Next-specific glue stays in `app/`.
- **Domain words from `GLOSSARY.md`** in names and types (Region, Store, Pull,
  Reference Time, Not Connected Store, ...).
- **Return plain objects**, not Drizzle rows with internal columns.

## Files

- `context.ts` — `MonitoringContext`, `ReferenceTime`, `ActingUser` (stub).
- `locations.ts` — Regions and Stores.
- `catalog.ts` — the product catalog (seeded only, no CRUD).
- `seed.ts`, `seed-catalog.ts` — demo seeder (idempotent). Tests reuse it as a fixture.

## Tests

Tests sit next to the code (`*.test.ts`) and exercise these functions only —
never query tables directly to assert. They run against real PostgreSQL:

- `test/global-setup.ts` drops, recreates and migrates one database per worktree
  (`sm_test_<worktree>_<hash>`, override with `TEST_DB_NAME`; server from
  `TEST_ADMIN_URL`, default `postgres://postgres:postgres@localhost:54329/postgres`).
- `test/setup.ts` truncates every table before each test, so each test seeds what
  it needs (e.g. `await seedDemoData(ctx)`) and the suite gives the same result
  on every run.
- `test/context.ts` exports `ctx` (and `testDb`) pointed at the test database.
  Later fakes (email outbox, in-process simulator) are added to this `ctx`.
- Test files run one at a time (`fileParallelism: false`) because they share one
  database.

```ts
import { ctx } from "@/test/context";
import { STUB_ALL_STORES_USER } from "./context";

it("...", async () => {
  await seedDemoData(ctx);
  const regions = await listRegionsWithStores(ctx, STUB_ALL_STORES_USER);
  expect(regions).toHaveLength(3);
});
```

## Schema changes

Edit `lib/db/schema.ts`, then `bun run db:generate --name <slug>` and commit the
new `drizzle/` files. If another branch added a migration with the same number,
delete yours (SQL + snapshot + journal entry) and regenerate after merging.
