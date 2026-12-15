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
