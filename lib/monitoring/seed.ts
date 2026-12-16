import { eq, sql } from "drizzle-orm";

import { products, regions, stores, user } from "@/lib/db/schema";
import type { Role } from "@/lib/roles";
import { DEFAULT_SIMULATOR_ACCESS_TOKEN } from "@/lib/simulator/constants";

import type { MonitoringContext } from "./context";
import { demoCatalog } from "./seed-catalog";
import { provisionUser } from "./users";

const DEMO_LOCATIONS = [
  {
    region: "Jabodetabek",
    stores: [
      { code: "JKT-01", name: "Sentosa Mart Kemang" },
      { code: "JKT-02", name: "Sentosa Mart Kelapa Gading" },
      { code: "JKT-03", name: "Sentosa Mart BSD" },
    ],
  },
  {
    region: "Jawa Barat",
    stores: [
      { code: "JBR-01", name: "Sentosa Mart Dago" },
      { code: "JBR-02", name: "Sentosa Mart Cimahi" },
      { code: "JBR-03", name: "Sentosa Mart Bogor" },
    ],
  },
  {
    region: "Jawa Timur",
    stores: [
      { code: "JTM-01", name: "Sentosa Mart Darmo" },
      { code: "JTM-02", name: "Sentosa Mart Sidoarjo" },
      { code: "JTM-03", name: "Sentosa Mart Malang" },
    ],
  },
] as const;


/** The address of a Store's simulated Store System in this app (ADR 0002). */
export function simulatedStoreSystemUrl(appUrl: string, code: string): string {
  return new URL(`/api/sim/stores/${encodeURIComponent(code)}`, appUrl).toString();
}

/**
 * Seeds the demo's 3 Regions, 9 Not Connected Stores and 200 catalog products.
 * Every Store points at the simulated Store System of this app.
 * Safe to run more than once: existing rows are left as they are, except a
 * Store without an address or token, which gets the simulator's.
 */
export async function seedDemoData(
  { db, appUrl }: MonitoringContext,
  /** `simulatorBaseUrl`: where the app reaches its own simulator; defaults to the app URL. */
  options: { simulatorAccessToken?: string; simulatorBaseUrl?: string } = {},
) {
  const simulatorBaseUrl = options.simulatorBaseUrl ?? appUrl;
  const accessToken = options.simulatorAccessToken ?? DEFAULT_SIMULATOR_ACCESS_TOKEN;
  await db.transaction(async (tx) => {
    for (const location of DEMO_LOCATIONS) {
      await tx
        .insert(regions)
        .values({ name: location.region })
        .onConflictDoNothing({ target: regions.name });
      const [region] = await tx
        .select({ id: regions.id })
        .from(regions)
        .where(eq(regions.name, location.region));
      await tx
        .insert(stores)
        .values(
          location.stores.map((s) => ({
            ...s,
            regionId: region.id,
            storeSystemUrl: simulatedStoreSystemUrl(simulatorBaseUrl, s.code),
            accessToken,
          })),
        )
        .onConflictDoUpdate({
          target: stores.code,
          set: {
            storeSystemUrl: sql`excluded.store_system_url`,
            accessToken: sql`excluded.access_token`,
          },
          setWhere: sql`${stores.storeSystemUrl} = '' or ${stores.accessToken} = ''`,
        });
    }
    await tx
      .insert(products)
      .values(demoCatalog())
      .onConflictDoNothing({ target: products.code });
  });
}

type DemoUser = { label: string; name: string; role: Role; region?: string; store?: string };

const DEMO_USERS: DemoUser[] = [
  { label: "admin", name: "Putu Wirawan", role: "admin" },
  { label: "bi-lead", name: "Dewi Lestari", role: "bi_lead" },
  { label: "bi-analyst", name: "Rina Anggraini", role: "bi_analyst" },
  { label: "rm-jabodetabek", name: "Yohana Simatupang", role: "regional_manager", region: "Jabodetabek" },
  { label: "rm-jawa-barat", name: "Sri Wahyuni", role: "regional_manager", region: "Jawa Barat" },
  { label: "rm-jawa-timur", name: "Bambang Setiawan", role: "regional_manager", region: "Jawa Timur" },
  { label: "sm-jtm-01", name: "Fajar Nugroho", role: "store_manager", store: "JTM-01" },
];

/**
 * Seeds one user per role: Admin, BI Lead, BI Analyst, a Regional Manager per
 * Region and a Store Manager, all with the given password and no invite
 * email. `email` maps a label such as "bi-lead" to an address: Resend test
 * addresses or the owner's own, never made-up domains. Run after
 * `seedDemoData`. Existing users (by email) are left as they are.
 */
export async function seedDemoUsers(
  ctx: MonitoringContext,
  options: { password: string; email: (label: string) => string },
) {
  for (const demo of DEMO_USERS) {
    const email = options.email(demo.label).toLowerCase();
    const [existing] = await ctx.db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (existing) continue;
    const [region] = demo.region
      ? await ctx.db.select({ id: regions.id }).from(regions).where(eq(regions.name, demo.region))
      : [];
    const [store] = demo.store
      ? await ctx.db.select({ id: stores.id }).from(stores).where(eq(stores.code, demo.store))
      : [];
    await provisionUser(ctx, {
      name: demo.name,
      email,
      role: demo.role,
      regionId: region?.id,
      storeId: store?.id,
      password: options.password,
    });
  }
}
