import { inject } from "vitest";

import { createDb } from "@/lib/db/client";
import type { MonitoringContext } from "@/lib/monitoring/context";

/** One pool per test file, pointed at this worktree's test database. */
export const testDb = createDb(inject("databaseUrl"));

/** The context every service-layer call in a test receives. */
export const ctx: MonitoringContext = { db: testDb };
