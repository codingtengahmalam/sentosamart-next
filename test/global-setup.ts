import { createHash } from "node:crypto";
import path from "node:path";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Recreates this worktree's test database and migrates it, once per run.
 * The name is derived from the checkout path so parallel worktrees never share one.
 */
export default async function setup(project: TestProject) {
  const root = process.cwd();
  const slug = path
    .basename(root)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .slice(0, 30);
  const hash = createHash("sha1").update(root).digest("hex").slice(0, 8);
  const dbName = process.env.TEST_DB_NAME ?? `sm_test_${slug}_${hash}`;
  const adminUrl =
    process.env.TEST_ADMIN_URL ??
    "postgres://postgres:postgres@localhost:54329/postgres";

  const admin = new Client({ connectionString: adminUrl });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Cannot reach PostgreSQL at ${adminUrl}. Start it with \`bun run db:up\`.`,
      { cause: error },
    );
  }
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const url = new URL(adminUrl);
  url.pathname = `/${dbName}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  await migrate(drizzle({ client }), {
    migrationsFolder: path.join(root, "drizzle"),
  });
  await client.end();

  project.provide("databaseUrl", url.toString());
}
