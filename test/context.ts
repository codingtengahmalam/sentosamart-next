import { inject } from "vitest";

import { createDb } from "@/lib/db/client";
import { createOutbox } from "@/lib/email/outbox";
import { createMonitoringContext } from "@/lib/monitoring/create-context";
import { createFakeReportPdf } from "@/test/fake-report-pdf";
import { createSimulator, DEFAULT_SIMULATOR_ACCESS_TOKEN, inProcessStoreSystems } from "@/lib/simulator/simulator";

/** One pool per test file, pointed at this worktree's test database. */
export const testDb = createDb(inject("databaseUrl"));

/** Every email the service layer sends in a test lands here. */
export const outbox = createOutbox();

/**
 * The simulated Store System, called in-process. A small scale (about 10
 * transactions a day) keeps a 90-day first Pull fast; the rules are the same.
 */
export const simulator = createSimulator({ accessToken: DEFAULT_SIMULATOR_ACCESS_TOKEN, scale: 0.05 });

/** PDF Reports asked for in a test (no real rendering at the service seam). */
export const reportPdfs = createFakeReportPdf();

/** The context every service-layer call in a test receives. */
export const ctx = createMonitoringContext({
  db: testDb,
  email: outbox,
  appUrl: "http://localhost:3000",
  authSecret: "test-secret-that-is-at-least-32-characters-long",
  storeSystems: inProcessStoreSystems(simulator),
  reportPdf: (request) => reportPdfs.render(request),
});
