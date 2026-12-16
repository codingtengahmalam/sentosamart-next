# Sentosa Mart Store Monitoring (demo)

Next.js app; see `GLOSSARY.md`, `docs/adr/` and spec issue #1.

## Development

Requires Docker, Bun and Node 22+.

```bash
bun install
bun run db:up              # PostgreSQL 17 in docker compose, host port 54329
cp env.example .env.local  # use your own database name per worktree
bun run db:migrate         # creates the database if missing, applies drizzle/
bun run db:seed            # 3 Regions, 9 Not Connected Stores, 200 products, 1 user per role (idempotent)
bun run dev
```

The compose project name is pinned (`sentosamart`), so all git worktrees share
one PostgreSQL container; each worktree uses its own database on it.

Log in at `/login` with a seeded user and `SEED_USER_PASSWORD`, e.g.
`delivered+admin@resend.dev` (Admin), `delivered+bi-lead@resend.dev`,
`delivered+bi-analyst@resend.dev`, `delivered+rm-jawa-barat@resend.dev`,
`delivered+sm-jtm-01@resend.dev` (or `SEED_EMAIL` plus-addresses). There is no
sign-up: the Admin creates users on `/pengguna`, and each one sets a password
from an emailed link. Without `RESEND_API_KEY`, development prints emails
(with their links) to the server log.

### Demo data: the simulated Store System

With `SIMULATOR_ENABLED=true` the app serves a simulated Store System for every
Store at `/api/sim/stores/<code>` (ADR 0002), and **Kontrol demo** (`/kontrol`,
Admin only) shows the scenario panels. Nothing runs on a timer (ADR 0005): pick
a Reference Time on Kontrol demo and press **Tarik penjualan**; the Pull, late
check and report-run buttons are there whether or not the simulator is on. A Store's first Pull brings in 90 days of
history (about 60,000 sale lines a Store) and turns it from "Toko baru" into
connected. The seeder points the demo Stores at `BETTER_AUTH_URL` + the
simulator path, so seed with the same `BETTER_AUTH_URL` the app runs on.

**Tarik stok** reads each Store's stock per Batch. The simulator derives it
from its own sales and restocks each product on its own delivery cycle.
Under **Skenario: produk habis** you can empty one product at a Store. The
next stock Pull opens a Stockout and emails the Regional Managers of that
Region; **Isi ulang stok** clears the scenario, and the next Pull closes the
Stockout. Scenarios live in the server's memory and reset on restart.

**Tarik member** reads each Store's Members: about 2,000 across the demo
Stores, joining a few days apart since 2024. Some stop shopping after a while
(Inactive Members), and a few Member Sales happen away from the Home Store.
The Member card page shows New, Active and Inactive Members per Home Store.

**Tarik semua** runs the three Pulls in turn. Under **Skenario: toko tidak
merespons** a Store's simulated system starts failing every request. Pull
again later, then press **Cek toko telat** with a Reference Time more than 2
hours after that Store's last successful Pull: it opens a Late Period, emails
every BI Lead once, and marks the Store on Ringkasan, Penjualan and Status
data toko. **Merespons lagi** and a full Pull close the Late Period.

Under **Skenario: penjualan turun** a Store makes only part of its usual
transactions on the chosen day. The first sales Pull at 10.00 or later that
day compares the day so far with the same weekday's baseline; each Store is
evaluated once a day, so set the scenario before that Pull. At 20% or more below, it
emails the Region's Regional Managers once that day, shows the blue callout
on Ringkasan, and lists the Alert on the **Alert** page, which every role
except the Admin sees for its own scope. **Pulihkan** clears the scenario.

### PDF Reports

**Laporan** builds a PDF Report for all Stores, one Region or one Store of
the user's scope, over at most 3 months; Ringkasan's **Buat laporan PDF**
opens it pre-filled. The server has Chromium (Playwright) print the internal
page `/internal/report-print`, which opens only with a short-lived signed
token, at most 2 pages at a time. Chromium must be installed once:

```bash
bunx playwright-core install --only-shell chromium
```

or point `CHROMIUM_EXECUTABLE_PATH` at an existing one. The test suite's PDF
smoke test needs it too.

A BI Lead schedules Reports under **Laporan terjadwal** (**+ Jadwal baru**):
daily (yesterday), weekly (last Monday to Sunday, sent on Mondays) or monthly
(last month, sent on the 1st), for a scope and recipients whose own scope
covers it. Nothing sends on its own (ADR 0005): on **Kontrol demo**, pick a
Reference Time and press **Kirim laporan jatuh tempo**. Each due period is
emailed once with its PDF attached; a send that still fails after 4 attempts
is Failed, emails every BI Lead, and is tried again by the next run.
**Riwayat pengiriman** lists every Report Delivery.

### Exports

Every data table has **Ekspor Excel/CSV**. The file holds the rows the page
shows for the same filters and the user's scope, read when the button is
pressed, streamed from `/api/ekspor/<tabel>?format=xlsx|csv`. Lists the page
pages or caps (Inactive Members, Alerts) export every matching row. Above one
Excel sheet (1,048,575 rows) only CSV is offered. The CSV is UTF-8 with a BOM
and comma separators, so Excel opens it with the right characters.

## Production

The VPS deployment runs from `compose.production.yaml`: the app image
(`Dockerfile`, with Chromium) and PostgreSQL. Settings go in `deploy.env`, using
`deploy.env.example` as the template. Migrations run when the app starts;
seeding is `docker compose ... exec app bun scripts/seed.ts`.
`docs/deploy.md` is the runbook: first deploy, updating, backups and the simulator.

## Tests

```bash
bun run test        # vitest run (not `bun test`, which is Bun's own runner)
bun run test:watch
```

Tests need the database container running (`bun run db:up`). They create and
migrate their own per-worktree test database; your dev data is untouched.
Conventions for the service layer and its tests: `lib/monitoring/README.md`.

## Database changes

Edit `lib/db/schema.ts`, run `bun run db:generate --name <slug>`, commit
`drizzle/`, then `bun run db:migrate`.

## Checks

`bun run lint`, `bun run test`, `bun run build`.
