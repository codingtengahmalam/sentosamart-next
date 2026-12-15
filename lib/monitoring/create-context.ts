import type { BetterAuthPlugin } from "better-auth";

import { createAuth } from "@/lib/auth/create-auth";
import type { Db } from "@/lib/db/client";
import type { EmailSender } from "@/lib/email/types";
import type { StoreSystemConnector } from "@/lib/store-system/contract";
import { httpStoreSystems } from "@/lib/store-system/http-client";

import type { MonitoringContext, ReportPdfRenderer } from "./context";

const noPdfRenderer: ReportPdfRenderer = async () => {
  throw new Error("No PDF renderer is configured.");
};

/** Wires the database, email sender, auth and Store System access into one service-layer context. */
export function createMonitoringContext(options: {
  db: Db;
  email: EmailSender;
  appUrl: string;
  authSecret: string;
  authPlugins?: BetterAuthPlugin[];
  /** Defaults to the HTTP client of the Store System contract. */
  storeSystems?: StoreSystemConnector;
  /** Prints PDF Reports; without one, every Report Delivery fails. */
  reportPdf?: ReportPdfRenderer;
}): MonitoringContext {
  const setPasswordTokens = new Map<string, string>();
  return {
    db: options.db,
    email: options.email,
    appUrl: options.appUrl,
    setPasswordTokens,
    storeSystems: options.storeSystems ?? httpStoreSystems(),
    reportPdf: options.reportPdf ?? noPdfRenderer,
    auth: createAuth({
      db: options.db,
      baseURL: options.appUrl,
      secret: options.authSecret,
      plugins: options.authPlugins,
      onSetPasswordToken: (user, token) => setPasswordTokens.set(user.id, token),
    }),
  };
}
