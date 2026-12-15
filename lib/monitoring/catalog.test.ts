import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { ALL_STORES_READER } from "@/test/fixtures";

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
});
