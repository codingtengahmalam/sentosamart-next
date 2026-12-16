# Production image of the Sentosa Mart monitoring app (spec #1: one Next.js
# app container next to PostgreSQL). Chromium is installed for PDF Reports.
#
#   docker compose -f compose.production.yaml build
#
# NODE_IMAGE can point at a mirror or a base with a corporate CA; it must be
# Debian or Ubuntu for Playwright's --with-deps.
ARG NODE_IMAGE=node:22-bookworm-slim
ARG BUN_IMAGE=oven/bun:1.4.0

FROM ${BUN_IMAGE} AS bun

# --- dependencies (all, for the build) ---------------------------------------
FROM ${NODE_IMAGE} AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# --- build -------------------------------------------------------------------
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN bun run build

# --- runtime -----------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PORT=3000 \
    INTERNAL_BASE_URL=http://127.0.0.1:3000

# Production dependencies, then Chromium (headless shell) and its system
# libraries at exactly the playwright-core version in package.json.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production \
 && node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium \
 && rm -rf /var/lib/apt/lists/* /root/.cache /root/.bun/install/cache

# The built app, plus what the migrate and seed commands run from source.
COPY --from=build /app/.next ./.next
COPY next.config.ts tsconfig.json ./
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY lib ./lib

EXPOSE 3000
# Migrations run on every start; seeding is a separate command (see docs/deploy.md).
CMD ["sh", "scripts/start.sh"]
