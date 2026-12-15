#!/bin/sh
# Container start: apply pending migrations, then serve the app.
set -e
bun scripts/migrate.ts
exec node node_modules/next/dist/bin/next start -p "${PORT:-3000}"
