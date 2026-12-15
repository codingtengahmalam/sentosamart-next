import "server-only";

import { nextCookies } from "better-auth/next-js";

import { readConfig } from "@/lib/config";
import { appDb } from "@/lib/db";
import { createConsoleSender } from "@/lib/email/console";
import { createResendSender } from "@/lib/email/resend";
import type { EmailSender } from "@/lib/email/types";
import type { MonitoringContext } from "@/lib/monitoring/context";
import { createMonitoringContext } from "@/lib/monitoring/create-context";
import { chromiumReportRenderer } from "@/lib/reports/chromium-renderer";

const globalForContext = globalThis as unknown as { monitoringContext?: MonitoringContext };

/**
 * Resend when a key is configured. Without one, development prints emails to
 * the log and production fails each send (so it is recorded as failed), while
 * everything that sends no email keeps working.
 */
function emailSender(): EmailSender {
  const config = readConfig();
  if (config.resendApiKey) {
    return createResendSender({ apiKey: config.resendApiKey, from: config.emailFrom });
  }
  if (process.env.NODE_ENV === "production") {
    return {
      async send() {
        throw new Error("RESEND_API_KEY is not set. See env.example.");
      },
    };
  }
  return createConsoleSender();
}

/**
 * The service-layer context of the running app: the app's database, Resend
 * and Better Auth with Next.js cookie handling. Created on first use.
 */
export function appContext(): MonitoringContext {
  if (!globalForContext.monitoringContext) {
    const config = readConfig();
    globalForContext.monitoringContext = createMonitoringContext({
      db: appDb(),
      email: emailSender(),
      appUrl: config.appUrl,
      authSecret: config.authSecret,
      authPlugins: [nextCookies()],
      reportPdf: chromiumReportRenderer({
        internalUrl: config.internalUrl,
        signingKey: config.reportSigningKey,
        executablePath: config.chromiumExecutablePath,
      }),
    });
  }
  return globalForContext.monitoringContext;
}
