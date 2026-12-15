// Creates the DATABASE_URL database if it is missing, then applies drizzle/ migrations.
// Run: bun run db:migrate
import path from "node:path";

import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

loadEnvConfig(process.cwd());

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set. Copy env.example to .env.local.");

const url = new URL(databaseUrl);
const dbName = decodeURIComponent(url.pathname.slice(1));
const adminUrl = new URL(databaseUrl);
adminUrl.pathname = "/postgres";

const admin = new Client({ connectionString: adminUrl.toString() });
await admin.connect();
const exists = await admin.query("select 1 from pg_database where datname = $1", [dbName]);
if (exists.rowCount === 0) {
  await admin.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`);
  console.log(`Created database ${dbName}`);
}
await admin.end();

const client = new Client({ connectionString: databaseUrl });
await client.connect();
await migrate(drizzle({ client }), { migrationsFolder: path.join(process.cwd(), "drizzle") });
await client.end();
console.log(`Migrated ${dbName}`);
