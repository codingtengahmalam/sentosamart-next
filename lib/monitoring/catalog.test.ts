import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { ALL_STORES_READER, givenUser } from "@/test/fixtures";

import { listCatalogProducts } from "./catalog";
import { seedDemoData } from "./seed";

// The 7 categories accepted in docs/design/README.md.
const DESIGN_CATEGORIES = [
  "Sembako",
  "Minuman",
  "Makanan ringan",
  "Susu dan olahan",
  "Kebutuhan rumah",
  "Perawatan diri",
  "Lainnya",
];

describe("listCatalogProducts", () => {
  it("returns the 200 seeded products, each with a unique code, a name and a design category", async () => {
    await seedDemoData(ctx);

    const products = await listCatalogProducts(ctx, ALL_STORES_READER);

    expect(products).toHaveLength(200);
    expect(new Set(products.map((p) => p.code)).size).toBe(200);
    for (const product of products) {
      expect(product.name).not.toBe("");
      expect(DESIGN_CATEGORIES).toContain(product.category);
    }
    expect(new Set(products.map((p) => p.category))).toEqual(
      new Set(DESIGN_CATEGORIES),
    );
  });

  it("is the same whole catalog for every role, including a Store Manager", async () => {
    await seedDemoData(ctx);
    const users = [
      await givenUser(ctx, { role: "admin" }),
      await givenUser(ctx, { role: "bi_lead" }),
      await givenUser(ctx, { role: "bi_analyst" }),
      await givenUser(ctx, { role: "regional_manager", region: "Jawa Timur" }),
      await givenUser(ctx, { role: "store_manager", store: "JTM-01" }),
    ];
    for (const user of users) {
      expect(await listCatalogProducts(ctx, user)).toHaveLength(200);
    }
  });
});
