import { seedDemoData } from "@/lib/monitoring/seed";
import { listRegionsWithStores } from "@/lib/monitoring/locations";
import type { ActingUser, MonitoringContext } from "@/lib/monitoring/context";
import { getActingUser, provisionUser } from "@/lib/monitoring/users";
import type { Role } from "@/lib/roles";

let counter = 0;

/**
 * A user with a role, created the way the seeder does (no invite email).
 * Pass a Region name for a Regional Manager or a Store code for a Store Manager.
 */
export async function givenUser(
  ctx: MonitoringContext,
  options: { role: Role; region?: string; store?: string; name?: string; email?: string; password?: string },
): Promise<ActingUser> {
  counter += 1;
  const regions = await listRegionsWithStores(ctx, ALL_STORES_READER);
  const regionId = options.region
    ? regions.find((r) => r.name === options.region)?.id
    : undefined;
  const storeId = options.store
    ? regions.flatMap((r) => r.stores).find((s) => s.code === options.store)?.id
    : undefined;
  if (options.region && !regionId) throw new Error(`No Region ${options.region}`);
  if (options.store && !storeId) throw new Error(`No Store ${options.store}`);
  const { id } = await provisionUser(ctx, {
    name: options.name ?? `${options.role} ${counter}`,
    email: options.email ?? `delivered+${options.role}-${counter}@resend.dev`,
    role: options.role,
    regionId,
    storeId,
    password: options.password,
  });
  const user = await getActingUser(ctx, id);
  if (!user) throw new Error("User was not created");
  return user;
}

/**
 * An acting user that sees every Store, for reads in tests that are not about
 * Location Scope. It has no user record.
 */
export const ALL_STORES_READER: ActingUser = {
  id: "fixture",
  name: "Fixture",
  email: "fixture@resend.dev",
  role: "bi_analyst",
  scope: { kind: "all" },
};

/** The demo's 3 Regions, 9 Stores and catalog. */
export async function givenDemoLocations(ctx: MonitoringContext) {
  await seedDemoData(ctx);
}

/** The set-password token in a set-password email. */
export function setPasswordToken(text: string): string {
  const match = text.match(/\/set-password\?token=([^\s&"]+)/);
  if (!match) throw new Error("No set-password link in the email");
  return decodeURIComponent(match[1]);
}
