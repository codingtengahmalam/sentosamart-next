import { eq } from "drizzle-orm";

import { products, regions, stores } from "@/lib/db/schema";

import type { MonitoringContext } from "./context";
import { demoCatalog } from "./seed-catalog";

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

/**
 * Seeds the demo's 3 Regions, 9 Not Connected Stores and 200 catalog products.
 * Safe to run more than once: existing rows are left as they are.
 */
export async function seedDemoData({ db }: MonitoringContext) {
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
        .values(location.stores.map((s) => ({ ...s, regionId: region.id })))
        .onConflictDoNothing({ target: stores.code });
    }
    await tx
      .insert(products)
      .values(demoCatalog())
      .onConflictDoNothing({ target: products.code });
  });
}
