import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import { NotFoundError } from "./errors";
import { listVisibleStores, requireVisibleRegion, requireVisibleStore } from "./scope";

const ALL_CODES = [
  "JBR-01", "JBR-02", "JBR-03",
  "JKT-01", "JKT-02", "JKT-03",
  "JTM-01", "JTM-02", "JTM-03",
];

async function visibleCodes(user: Parameters<typeof listVisibleStores>[1]) {
  return (await listVisibleStores(ctx, user)).map((s) => s.code);
}

describe("the Stores a user may see", () => {
  it("are all Stores for the Admin, BI Lead and BI Analyst", async () => {
    await givenDemoLocations(ctx);
    for (const role of ["admin", "bi_lead", "bi_analyst"] as const) {
      const user = await givenUser(ctx, { role });
      expect(await visibleCodes(user)).toEqual(ALL_CODES);
    }
  });

  it("are the Stores of their Region for a Regional Manager", async () => {
    await givenDemoLocations(ctx);
    const manager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });

    expect(await visibleCodes(manager)).toEqual(["JBR-01", "JBR-02", "JBR-03"]);
  });

  it("is their own Store for a Store Manager", async () => {
    await givenDemoLocations(ctx);
    const manager = await givenUser(ctx, { role: "store_manager", store: "JKT-02" });

    expect(await visibleCodes(manager)).toEqual(["JKT-02"]);
  });
});

describe("a Store or Region outside the scope", () => {
  it("is refused exactly like one that does not exist", async () => {
    await givenDemoLocations(ctx);
    const analyst = await givenUser(ctx, { role: "bi_analyst" });
    const stores = await listVisibleStores(ctx, analyst);
    const jkt02 = stores.find((s) => s.code === "JKT-02")!;
    const jbr01 = stores.find((s) => s.code === "JBR-01")!;
    const storeManager = await givenUser(ctx, { role: "store_manager", store: "JKT-02" });
    const regionalManager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });

    expect((await requireVisibleStore(ctx, storeManager, jkt02.id)).code).toBe("JKT-02");
    await expect(requireVisibleStore(ctx, storeManager, jbr01.id)).rejects.toThrow(NotFoundError);
    await expect(requireVisibleStore(ctx, storeManager, 999_999)).rejects.toThrow(NotFoundError);

    expect((await requireVisibleRegion(ctx, regionalManager, jbr01.regionId)).name).toBe("Jawa Barat");
    await expect(requireVisibleRegion(ctx, regionalManager, jkt02.regionId)).rejects.toThrow(NotFoundError);
    await expect(requireVisibleRegion(ctx, storeManager, jkt02.regionId)).rejects.toThrow(NotFoundError);
    expect((await requireVisibleRegion(ctx, analyst, jkt02.regionId)).name).toBe("Jabodetabek");
  });
});
