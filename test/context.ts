import { inject } from "vitest";

import { createDb } from "@/lib/db/client";
import { createOutbox } from "@/lib/email/outbox";
import { createMonitoringContext } from "@/lib/monitoring/create-context";

/** One pool per test file, pointed at this worktree's test database. */
export const testDb = createDb(inject("databaseUrl"));

/** Every email the service layer sends in a test lands here. */
export const outbox = createOutbox();

/** The context every service-layer call in a test receives. */
export const ctx = createMonitoringContext({
  db: testDb,
  email: outbox,
  appUrl: "http://localhost:3000",
  authSecret: "test-secret-that-is-at-least-32-characters-long",
});
