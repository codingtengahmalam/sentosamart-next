import type { BetterAuthPlugin } from "better-auth";

import { createAuth } from "@/lib/auth/create-auth";
import type { Db } from "@/lib/db/client";
import type { EmailSender } from "@/lib/email/types";

import type { MonitoringContext } from "./context";

/** Wires the database, email sender and auth into one service-layer context. */
export function createMonitoringContext(options: {
  db: Db;
  email: EmailSender;
  appUrl: string;
  authSecret: string;
  authPlugins?: BetterAuthPlugin[];
}): MonitoringContext {
  const setPasswordTokens = new Map<string, string>();
  return {
    db: options.db,
    email: options.email,
    appUrl: options.appUrl,
    setPasswordTokens,
    auth: createAuth({
      db: options.db,
      baseURL: options.appUrl,
      secret: options.authSecret,
      plugins: options.authPlugins,
      onSetPasswordToken: (user, token) => setPasswordTokens.set(user.id, token),
    }),
  };
}
