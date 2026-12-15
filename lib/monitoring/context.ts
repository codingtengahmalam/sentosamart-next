import type { Auth } from "@/lib/auth/create-auth";
import type { Db } from "@/lib/db/client";
import type { EmailSender } from "@/lib/email/types";
import type { Role } from "@/lib/roles";
import type { StoreSystemConnector } from "@/lib/store-system/contract";

import type { ReportRange, ReportScope } from "./reports";

/** A Report to print: its scope was checked against the asker (or the Scheduled Report's recipients). */
export type ReportPdfRequest = {
  scope: ReportScope;
  range: ReportRange;
  generatedBy: string;
  /** Epoch milliseconds. */
  generatedAt: number;
};

/** Prints a Report to PDF bytes. A rejected promise means no PDF. */
export type ReportPdfRenderer = (request: ReportPdfRequest) => Promise<Buffer>;

/**
 * Everything the service layer depends on, passed in explicitly so tests can
 * swap each part (`createMonitoringContext` builds it).
 */
export type MonitoringContext = {
  db: Db;
  /** The single email sender: Resend in the app, an in-memory outbox in tests. */
  email: EmailSender;
  /** Better Auth: credentials and sessions only, never roles or scope. */
  auth: Auth;
  /** Public base URL of the app, for links in emails. */
  appUrl: string;
  /** Set-password tokens just issued by Better Auth, by user id (users.ts takes them out). */
  setPasswordTokens: Map<string, string>;
  /** Opens a Store's Store System: HTTP in the app, the simulator in-process in tests. */
  storeSystems: StoreSystemConnector;
  /**
   * Prints a Report: Chromium on the internal print page in the app; a
   * stand-in in service tests (a smoke test covers the real printing).
   */
  reportPdf: ReportPdfRenderer;
};

/**
 * The moment an action treats as "now" (glossary: Reference Time).
 * Actions take it as a parameter and never read the clock themselves.
 */
export type ReferenceTime = Date;

/** Glossary: Location Scope. It follows from the role. */
export type LocationScope =
  | { kind: "all" }
  | { kind: "region"; regionId: number }
  | { kind: "store"; storeId: number };

/** The signed-in user a read or action is performed for. */
export type ActingUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  scope: LocationScope;
};
