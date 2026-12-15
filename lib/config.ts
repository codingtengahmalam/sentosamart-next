import { DEFAULT_SIMULATOR_ACCESS_TOKEN } from "@/lib/simulator/constants";

/**
 * Runtime configuration from the environment (see env.example). Read at
 * request time, never at import, so one Docker image serves any environment.
 */
export type AppConfig = {
  /** Public base URL of the app; links in emails point here. */
  appUrl: string;
  /**
   * Where the server reaches itself, for Chromium to open the internal print
   * page: `http://127.0.0.1:3000` in the container. Defaults to `appUrl`.
   */
  internalUrl: string;
  /** A Chromium to print PDFs with, instead of the one Playwright installs. */
  chromiumExecutablePath: string | undefined;
  /** Better Auth secret, at least 32 characters. */
  authSecret: string;
  /** Signs the short-lived PDF print tokens: REPORT_SIGNING_KEY, or the auth secret without one. */
  reportSigningKey: string;
  /** Resend API key. Without it, outside production, emails are printed to the server log. */
  resendApiKey: string | undefined;
  /** Sender, on a Resend-verified domain: "Monitoring Sentosa Mart <monitoring@example.com>". */
  emailFrom: string;
  /** Turns on the simulated Store System and the control page's scenarios (ADR 0002). */
  simulatorEnabled: boolean;
  /** The access token the simulated Store Systems accept; the seeder gives it to the demo Stores. */
  simulatorAccessToken: string;
};

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. See env.example.`);
  return value;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const appUrl = env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const authSecret = required(env, "BETTER_AUTH_SECRET");
  const simulatorEnabled = env.SIMULATOR_ENABLED === "true";
  // In production the simulator's public endpoints must not accept the token committed to this repo.
  if (simulatorEnabled && env.NODE_ENV === "production" && !env.SIMULATOR_ACCESS_TOKEN) {
    throw new Error("SIMULATOR_ACCESS_TOKEN is not set. See env.example.");
  }
  return {
    appUrl,
    internalUrl: env.INTERNAL_BASE_URL || appUrl,
    chromiumExecutablePath: env.CHROMIUM_EXECUTABLE_PATH || undefined,
    authSecret,
    reportSigningKey: env.REPORT_SIGNING_KEY || authSecret,
    resendApiKey: env.RESEND_API_KEY || undefined,
    emailFrom: env.EMAIL_FROM ?? "Monitoring Sentosa Mart <onboarding@resend.dev>",
    simulatorEnabled,
    simulatorAccessToken: env.SIMULATOR_ACCESS_TOKEN || DEFAULT_SIMULATOR_ACCESS_TOKEN,
  };
}
