// Seeds Regions, Stores, the catalog and one demo user per role into
// DATABASE_URL. Safe to run repeatedly. Run: bun run db:seed (after db:migrate)
import { loadEnvConfig } from "@next/env";

import { readConfig } from "@/lib/config";
import { createDb } from "@/lib/db/client";
import { createConsoleSender } from "@/lib/email/console";
import { createMonitoringContext } from "@/lib/monitoring/create-context";
import { seedDemoData, seedDemoUsers } from "@/lib/monitoring/seed";

loadEnvConfig(process.cwd());

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set. Copy env.example to .env.local.");
const password = process.env.SEED_USER_PASSWORD;
if (!password || password.length < 8) {
  throw new Error("SEED_USER_PASSWORD must be at least 8 characters. See env.example.");
}

/** you@example.com + "bi-lead" → you+bi-lead@example.com; default: Resend test addresses. */
function demoEmail(label: string): string {
  const own = process.env.SEED_EMAIL;
  if (!own) return `delivered+${label}@resend.dev`;
  const [local, domain] = own.split("@");
  return `${local}+${label}@${domain}`;
}

const config = readConfig();
const db = createDb(databaseUrl);
// The seeder sends no email: demo users get the password above.
const ctx = createMonitoringContext({
  db,
  email: createConsoleSender(),
  appUrl: config.appUrl,
  authSecret: config.authSecret,
});
// Pulls reach the simulator the way the server reaches itself (INTERNAL_BASE_URL in the container).
await seedDemoData(ctx, { simulatorAccessToken: config.simulatorAccessToken, simulatorBaseUrl: config.internalUrl });
await seedDemoUsers(ctx, { password, email: demoEmail });
await db.$client.end();
console.log("Seeded demo Regions, Stores, catalog and users");
