// Seeds Regions, Stores and the catalog into DATABASE_URL. Safe to run repeatedly.
// Run: bun run db:seed   (after bun run db:migrate)
import { loadEnvConfig } from "@next/env";

import { createDb } from "@/lib/db/client";
import { seedDemoData } from "@/lib/monitoring/seed";

loadEnvConfig(process.cwd());

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set. Copy env.example to .env.local.");

const db = createDb(databaseUrl);
await seedDemoData({ db });
await db.$client.end();
console.log("Seeded demo Regions, Stores and catalog");
