# Monitoring service layer

Every screen, route handler, server action and control-page button is a thin
caller of a function in this folder. Business rules live here, not in `app/`.

## Conventions

- **Context first.** Every function takes a `MonitoringContext` (`context.ts`) as
  its first argument: the database, the email sender, Better Auth and the app
  URL, and the PDF renderer port `reportPdf` (`create-context.ts` wires them;
  the app prints with Chromium, tests use `test/fake-report-pdf.ts`). Never import `@/lib/db` (the app
  singleton) in this folder — the app passes `appContext()` from
  `lib/server/context.ts`, tests pass `ctx` from `test/context.ts`.
- **Actions take an explicit Reference Time.** Anything time-based (Pulls,
  late-store check, Scheduled Report runs) receives `referenceTime: ReferenceTime`
  as a parameter and never calls `new Date()` / `Date.now()` itself.
  Shape: `pullSales(ctx, { storeId }, referenceTime)`.
- **Reads take the acting user.** Every read takes `user: ActingUser` (role and
  Location Scope) and returns only what that scope allows; start from
  `scope.ts` (`listVisibleStores`, `storeScopeCondition`, `requireVisibleStore`).
  Out of scope is answered exactly like a missing record: throw `NotFoundError`
  (`errors.ts`); pages turn it into `notFound()`.
  Shape: `listRegionsWithStores(ctx, user)`.
- **Role checks live here too.** Admin-only back-office functions refuse other
  roles with `NotFoundError`; server actions only pass the signed-in user along.
  Time-based actions (Pulls, late-store check, report runs) take no user, so a
  scheduler could call them; their callers check the role.
- **Store Systems through the contract.** `ctx.storeSystems(store)` opens a
  Store's Store System (`lib/store-system/contract.ts`): HTTP in the app, the
  simulator (`lib/simulator/`) in-process in tests.
- **No Next.js imports** (`next/*`, `server-only`, cookies, headers) here, so the
  layer runs under Vitest and in scripts. Next-specific glue stays in `app/`.
- **Domain words from `GLOSSARY.md`** in names and types (Region, Store, Pull,
  Reference Time, Not Connected Store, ...).
- **Return plain objects**, not Drizzle rows with internal columns.

## Files

- `context.ts` — `MonitoringContext`, `ReferenceTime`, `LocationScope`, `ActingUser`.
- `create-context.ts` — builds a context from a database, email sender and auth secret.
- `errors.ts` — `NotFoundError` (missing or out of scope), `ValidationError`.
- `scope.ts` — the Stores a user's Location Scope allows.
- `users.ts` — users, roles, Location Scope, login, set-password email, last visit.
- `locations.ts` — Regions and Stores, as a user's scope allows.
- `stores-admin.ts` — Admin back office: create/rename Regions; add, edit, move
  (only while Not Connected) and deactivate Stores; the Admin home figures.
  The Store access token is write-only and never returned.
- `catalog.ts` — the product catalog (seeded only, no CRUD).
- `pulls.ts` — Pulls from Store Systems at a Reference Time (`pullSales`), the
  per-Store last successful Pull (`listPullStatus`, `lastSalesPullAt`) and the
  accuracy check against a Store's own daily totals. Pulls are actions a
  scheduler could also call, so they take no acting user; the control page
  checks the Admin role before calling them.
- `sales.ts` — the sales dashboards: KPI summary, per hour, per category,
  per Region, per Store, per product, all for one period switch and narrowed
  to one Region or Store of the scope. Every read runs one windowed
  aggregation over `sale_lines`. "Today" ends at the latest sales Pull of the
  day; its baseline is the 4 most recent same weekdays up to the same time
  (no comparison with fewer than 4). Longer periods compare with the
  previous period of the same length. Deactivated Stores are left out; Not
  Connected Stores show with zero sales.
- `pulls.ts` also holds `pullStock`: current stock per Batch at a Reference
  Time. Each stock Pull records the total per product
  (`stock_observations`), which decides Carried Products and opens or closes
  Stockouts. A stock Pull at a Reference Time earlier than the Store's last
  one is skipped, so Stockouts stay in time order.
- `alerts.ts` — Alerts recorded against their occurrence (unique
  `occurrence`, e.g. `stockout:42`), so each is emailed once; one email per
  recipient, each delivery recorded. A Region with no Regional Manager still
  records the Alert.
- `stock-alerts.ts` — the Stockout Alert email (board 12, "Stok habis").
- `units-sold.ts` — units sold today and on an average same weekday.
- `stock.ts` — stock reads: the Stok KPIs, products Out of Stock, Expiring
  Soon Batches, Stockouts per month (in the month each starts), stock levels
  per Store, and the sidebar count.
- `pulls.ts` also holds `pullMembers`: every Member the first time, then
  those added or changed since the Store's last successful Member Pull, kept
  by card number (`members`). A Member whose Home Store code is unknown fails
  the Pull and nothing is saved.
- `members.ts` — Member reads, by Home Store. Last Activity is derived at read
  time: the later of the last Member Sale (`type = 'sale'`, returns do not
  count) at any Store and the join date. Windows count WIB Business Days back
  from today: New = joined at most 30 days ago, counted apart; of the rest,
  Active = Last Activity at most 60 days ago, Inactive = more than 60. Member
  Share = Member Sales ÷ Net Sales per Store, Region and (all-Store roles
  only) nationally. The Inactive Member list searches name (any case) or
  phone digits.
- `late.ts` — the Late Store check (`checkLateStores`, an action with a
  Reference Time): a connected Store whose oldest last successful Pull across
  sales, stock and Members (a kind never pulled counts from the moment the
  Store connected) is more than 2 hours old opens a Late Period (`late_periods`, one open per Store)
  and one Alert to every BI Lead ("Data telat"). Every successful Pull calls
  `closeLatePeriodIfCaughtUp`, which closes it once all three kinds are within
  2 hours again (never before the period started); no email. Reads: `lateStores` (markers), `listDataStatus`
  (Status data toko), `dataFreshness` (Kesegaran data), `lateDays` (the
  weekday baseline leaves out days with a Late Period).
- `pulls.ts` also holds `pullEverything` ("Tarik semua"): sales, stock, then
  Members.
- `sales-drop.ts` — the Sales Drop check, run at the end of each Store's
  successful sales Pull. From 10:00 WIB, the day's Net Sales up to the
  Reference Time are compared with the average up to the same time of day on
  the weekday baseline (`baselineDays`: 4 same weekdays without a Late
  Period within 8 weeks, none with fewer). The check is skipped while the
  Store has an open Late Period. Each Store is evaluated at most once per
  Business Day (`sales_drop_evaluations`): the first Pull from 10:00 that can
  evaluate claims the day. At least 20% below records one Alert
  (`sales_drop:<store>:<day>`) and emails the Region's Regional Managers
  ("Penjualan turun").
- `alert-history.ts` — Alert reads for the user's scope: `listAlerts` (the
  Alert page and the Ringkasan lists, with recipients and status: Stockout
  and Late Store Alerts are Aktif while their Stockout or Late Period is open
  and Pulih after; Sales Drop Alerts have none), `countAlertsNeedingAttention`
  (the sidebar badge: active Alerts plus today's Sales Drops) and
  `salesDropsToday` (the blue callout).
- `exports.ts` — the Excel/CSV export of each table (`prepareExport`): the same
  scoped read as the page, as columns with a type (text, integer, rupiah,
  percent, date, datetime) and row batches. Aggregate tables come in one batch;
  the Inactive Member list streams from a cursor. Paged or capped lists export
  every matching row. `lib/exports/write.ts` turns it into a CSV or `.xlsx`
  stream; `app/api/ekspor/[tabel]` serves it.
- `reports.ts` — the Report-data builder (spec #1, user stories 62–63) for all
  Stores, one Region or one Store over at most 3 months: Net Sales against the
  previous period of the same length, per Region (or per Store), the 10 best
  products and the 10 slowest of those carried in the range (in stock on a
  stock Pull in it or entering it, or sold in it; zero sellers included, ties
  by code), Stockouts started in the range, today's Expiring Soon products,
  Members at the range's end, Member Share, and Stores whose Late Periods
  overlap the range. Deactivated Stores keep their history here.
  `reportData` checks the user's scope; `buildReportData` serves the signed
  print page and Scheduled Report runs.
- `scheduled-reports.ts` — Scheduled Reports (user stories 64–68): BI Leads
  create, change and delete them; others get `NotFoundError`. A report has a
  cadence (daily: yesterday; weekly: Monday to Sunday of last week; monthly:
  last month), a scope (a Deactivated Store is refused) and recipients, who
  must be active users whose Location Scope covers that scope (BI, the
  Region's Regional Managers, the Store's Store Manager). `runDueReports`
  sends the reports due on the Reference Time's Business Day: it claims each
  period once (a second run skips it), re-checks recipients, builds the Report
  and its PDF (`ctx.reportPdf`), and emails it with up to 4 attempts. A period
  that still fails is recorded as Failed, every BI Lead gets "[Laporan gagal]",
  and the next run tries it again. Deliveries keep the report's name, so the
  history survives a deleted Scheduled Report. A Store's Scheduled Report
  still sends the periods that start by the day the Store was deactivated,
  then is no longer due.
- `cursor.ts` — `cursorRows`: a query's rows in batches from a server-side
  cursor, so a large export never sits in memory whole.
- `seed.ts`, `seed-catalog.ts` — demo seeder (idempotent): locations, catalog, one
  user per role. Tests reuse it as a fixture.

## Tests

Tests sit next to the code (`*.test.ts`) and exercise these functions only —
never query tables directly to assert. They run against real PostgreSQL:

- `test/global-setup.ts` drops, recreates and migrates one database per worktree
  (`sm_test_<worktree>_<hash>`, override with `TEST_DB_NAME`; server from
  `TEST_ADMIN_URL`, default `postgres://postgres:postgres@localhost:54329/postgres`).
- `test/setup.ts` truncates every table before each test, so each test seeds what
  it needs (e.g. `await seedDemoData(ctx)`) and the suite gives the same result
  on every run.
- `test/context.ts` exports `ctx` (and `testDb`) pointed at the test database,
  `simulator` (the simulated Store System at a small scale, ~10 transactions a
  day, wired into `ctx.storeSystems`),
  and `outbox`: every email the service layer sends lands there (cleared before
  each test; `outbox.failNext(n)` makes sends fail). Never Resend.
- `test/scripted-store-system.ts`: `scriptedStoreSystems({ code: { members, lines } })`
  answers the contract from data a test writes down (pass it as
  `{ ...ctx, storeSystems }`), for rules that need exact Members and sales.
- `test/fixtures.ts`: `givenDemoLocations(ctx)`, `givenUser(ctx, { role, region, store })`
  and `ALL_STORES_READER` for reads that are not about scope.
- Test files run one at a time (`fileParallelism: false`) because they share one
  database.

```ts
import { ctx } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

it("...", async () => {
  await givenDemoLocations(ctx);
  const manager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
  const regions = await listRegionsWithStores(ctx, manager);
  expect(regions.map((r) => r.name)).toEqual(["Jawa Barat"]);
});
```

## Schema changes

Edit `lib/db/schema.ts`, then `bun run db:generate --name <slug>` and commit the
new `drizzle/` files. If another branch added a migration with the same number,
delete yours (SQL + snapshot + journal entry) and regenerate after merging.
