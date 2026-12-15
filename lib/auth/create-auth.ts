import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";

import type { Db } from "@/lib/db/client";
import { account, session, user, verification } from "@/lib/db/auth-schema";

/** How long a set-password link stays valid: 3 days, long enough for an invite. */
export const SET_PASSWORD_LINK_SECONDS = 3 * 24 * 60 * 60;

export type CreateAuthOptions = {
  db: Db;
  /** Public base URL of the app, e.g. http://localhost:3000. */
  baseURL: string;
  /** At least 32 characters (BETTER_AUTH_SECRET). */
  secret: string;
  /**
   * Receives each set-password token Better Auth issues. The users service
   * sends the email itself, because Better Auth swallows errors thrown here.
   */
  onSetPasswordToken: (user: { id: string; email: string; name: string }, token: string) => void;
  /** Framework glue, e.g. `nextCookies()` in the app. Must come last. */
  plugins?: BetterAuthPlugin[];
};

/**
 * Better Auth with email and password and sign-up disabled. Users are created
 * by an Admin through the users service; the password-reset flow doubles as
 * the "set your password" email. Role and Location Scope are not stored here.
 */
export function createAuth({
  db,
  baseURL,
  secret,
  onSetPasswordToken,
  plugins = [],
}: CreateAuthOptions) {
  return betterAuth({
    appName: "Sentosa Mart",
    baseURL,
    secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: SET_PASSWORD_LINK_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        onSetPasswordToken(user, token);
      },
    },
    plugins: [admin({ bannedUserMessage: "Akun dinonaktifkan" }), ...plugins],
  });
}

export type Auth = ReturnType<typeof createAuth>;
