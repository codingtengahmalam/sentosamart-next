import "server-only";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";

import type { ActingUser } from "@/lib/monitoring/context";
import { getSessionUser, recordVisit } from "@/lib/monitoring/users";
import type { Role } from "@/lib/roles";

import { appContext } from "./context";

/**
 * The signed-in user of this request, or null. Records the visit after the
 * response (never as a render side effect). Deduplicated per request.
 */
export const getCurrentUser = cache(async (): Promise<ActingUser | null> => {
  const requestHeaders = await headers();
  const ctx = appContext();
  const user = await getSessionUser(ctx, requestHeaders);
  if (user) after(() => recordVisit(ctx, user.id, new Date()));
  return user;
});

/** The signed-in user; visitors without a valid session go to the login page. */
export async function requireUser(): Promise<ActingUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** The signed-in user if they have one of the roles; everyone else gets not-found. */
export async function requireRole(...roles: Role[]): Promise<ActingUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) notFound();
  return user;
}

/** Where a role lands after login. */
export function homePathFor(role: Role): string {
  return role === "admin" ? "/pengguna" : "/ringkasan";
}
