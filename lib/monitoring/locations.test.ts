import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";

import { STUB_ALL_STORES_USER } from "./context";
import { listRegionsWithStores } from "./locations";
import { seedDemoData } from "./seed";

describe("listRegionsWithStores", () => {
  it("returns the 3 seeded Regions, each with 3 Not Connected Stores", async () => {
    await seedDemoData(ctx);

    const regions = await listRegionsWithStores(ctx, STUB_ALL_STORES_USER);

    expect(regions).toHaveLength(3);
    for (const region of regions) {
      expect(region.stores).toHaveLength(3);
      for (const store of region.stores) {
        expect(store.status).toBe("not_connected");
      }
    }
    const storeCodes = regions.flatMap((r) => r.stores.map((s) => s.code));
    expect(new Set(storeCodes).size).toBe(9);
  });

  it("returns nothing when no Region exists", async () => {
    expect(await listRegionsWithStores(ctx, STUB_ALL_STORES_USER)).toEqual([]);
  });
});

describe("seedDemoData", () => {
  it("can run twice without duplicating Regions or Stores", async () => {
    await seedDemoData(ctx);
    await seedDemoData(ctx);

    const regions = await listRegionsWithStores(ctx, STUB_ALL_STORES_USER);

    expect(regions).toHaveLength(3);
    expect(regions.flatMap((r) => r.stores)).toHaveLength(9);
  });
});
