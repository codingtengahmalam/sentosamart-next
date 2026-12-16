# Deploying to a VPS

The demo runs as two containers from `compose.production.yaml`: the app (Next.js
with Chromium for PDF Reports) and PostgreSQL 17 with its data on a named volume.
There is no scheduler or worker (ADR 0005). Migrations run every time the app
container starts. Seeding is a separate command you run once.

All commands below run from the repository folder on the VPS. To shorten them,
define:

```bash
alias dc='docker compose -f compose.production.yaml --env-file deploy.env'
```

## What the host needs

- Docker Engine with the compose plugin (`docker compose version`).
- About 2 GB RAM and 10 GB disk. The image is about 3 GB unpacked: Node modules, Chromium and its libraries.
- A reverse proxy for HTTPS, such as Caddy or nginx. The app listens on
  `127.0.0.1:3000` by default.

## First deploy

1. Get the code:

   ```bash
   git clone https://github.com/codingtengahmalam/sentosamart-next.git
   cd sentosamart-next
   ```

2. Write the settings. Every variable is described in `deploy.env.example`.

   ```bash
   cp deploy.env.example deploy.env
   chmod 600 deploy.env
   ```

   Fill in at least these:
   - `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET`: generate each with `openssl rand -base64 32`.
   - `BETTER_AUTH_URL`: the public `https://` address.
   - `RESEND_API_KEY` and `EMAIL_FROM`.
   - `SIMULATOR_ACCESS_TOKEN` and `SEED_USER_PASSWORD`.

   `deploy.env` is git-ignored. Never commit it.

3. Build and start. The first start creates the database and applies every
   migration.

   ```bash
   dc up -d --build
   dc logs -f app      # wait for "Migrated sentosamart" and "Ready"
   ```

4. Seed the demo data: 3 Regions, 9 Stores, 200 products and one user per role.
   Running it again is safe.

   ```bash
   dc exec app bun scripts/seed.ts
   ```

5. Point the reverse proxy at `127.0.0.1:3000`. With Caddy, the whole
   `/etc/caddy/Caddyfile` is:

   ```
   monitoring.example.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

6. Open `BETTER_AUTH_URL`. Log in as `delivered+admin@resend.dev` (or your
   `SEED_EMAIL` plus-address) with `SEED_USER_PASSWORD`.

## Switching the simulator on for the demo

The simulated Store Systems and the scenario panels on **Kontrol demo** run
only with `SIMULATOR_ENABLED=true` (ADR 0002). Kontrol demo itself, with its
Pull, late check and report-run buttons, is always there for the Admin
(ADR 0005). The demo Stores are seeded to pull from
the app itself at `INTERNAL_BASE_URL` (`http://127.0.0.1:3000` in the
container), using `SIMULATOR_ACCESS_TOKEN`.

1. In `deploy.env`, set `SIMULATOR_ENABLED=true` and a `SIMULATOR_ACCESS_TOKEN`.
2. Recreate the app container: `dc up -d app`.
3. If you seeded before setting the token, the Stores still have the old one.
   Change it per Store under **Toko dan wilayah**, or seed a fresh database.
4. As the Admin, open **Kontrol demo**, pick a Reference Time, and press
   **Tarik semua**. The first Pull of each Store loads 90 days of history and
   takes a minute or two.

Set `SIMULATOR_ENABLED=false` and run `dc up -d app` to turn it off again;
the demo Stores' Pulls then fail, since their Store System is gone.
Scenarios live in the app's memory and are cleared on restart.

## Updating

```bash
git pull
dc up -d --build    # rebuilds the image; migrations run as the app starts
dc logs -f app
docker image prune -f
```

The database keeps its data across rebuilds and restarts; it lives on the
`sentosamart-prod_pgdata` volume. `dc down` keeps the volume.
`dc down -v` deletes the volume and every record in it.

## Backing up the database

Write a compressed dump:

```bash
dc exec -T db pg_dump -U sentosamart -Fc sentosamart > backup-$(date +%F).dump
```

Copy the file off the VPS. To restore it, stop the app, restore into the
database, then start the app again:

```bash
dc stop app
dc exec -T db pg_restore -U sentosamart -d sentosamart --clean --if-exists < backup-2026-12-15.dump
dc start app
```

To back up every night, add a cron line that runs the dump command.
Cron's `%` must be escaped as `\%`.

## Troubleshooting

- **Every email is marked failed.** `RESEND_API_KEY` is empty, or `EMAIL_FROM`
  is not on a domain verified in Resend.
- **The PDF fails or times out.** Check `dc logs app`.
  - Chromium needs the `shm_size` set in the compose file.
  - The app must reach itself at `INTERNAL_BASE_URL`.
- **Login links point to the wrong host.** Set `BETTER_AUTH_URL` to the
  public URL and run `dc up -d app`.
- **Building behind a TLS-intercepting proxy.** Set `NODE_IMAGE` in
  `deploy.env` to a Node image that trusts the proxy's CA.
