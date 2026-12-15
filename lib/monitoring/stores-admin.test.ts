import { describe, expect, it } from "vitest";

import { ctx } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import { NotFoundError, ValidationError } from "./errors";
import {
  addStore,
  changeStoreRegion,
  createRegion,
  deactivateStore,
  getAdminHome,
  listRegionsForAdmin,
  listStoresForAdmin,
  renameRegion,
  updateStore,
} from "./stores-admin";
import { disableUser } from "./users";

async function storeByCode(admin: Awaited<ReturnType<typeof givenUser>>, code: string) {
  return (await listStoresForAdmin(ctx, admin)).find((s) => s.code === code)!;
}

async function regionByName(admin: Awaited<ReturnType<typeof givenUser>>, name: string) {
  return (await listRegionsForAdmin(ctx, admin)).find((r) => r.name === name)!;
}

describe("Regions", () => {
  it("can be created and renamed by the Admin", async () => {
    const admin = await givenUser(ctx, { role: "admin" });

    const { id } = await createRegion(ctx, admin, { name: "Bali dan Nusa Tenggara" });
    await renameRegion(ctx, admin, id, { name: "Bali dan NTB" });

    expect((await listRegionsForAdmin(ctx, admin)).map((r) => r.name)).toEqual(["Bali dan NTB"]);
  });

  it("need a unique, non-empty name", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const jabar = await regionByName(admin, "Jawa Barat");

    await expect(createRegion(ctx, admin, { name: "Jawa Timur" })).rejects.toThrow(ValidationError);
    await expect(createRegion(ctx, admin, { name: "  " })).rejects.toThrow(ValidationError);
    await expect(renameRegion(ctx, admin, jabar.id, { name: "Jawa Timur" })).rejects.toThrow(ValidationError);
  });
});

describe("adding a Store", () => {
  it("makes a Not Connected Store in the chosen Region", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const jatim = await regionByName(admin, "Jawa Timur");

    await addStore(ctx, admin, {
      code: "JTM-04",
      name: "Sentosa Mart Kediri",
      regionId: jatim.id,
      storeSystemUrl: "https://kediri.toko.example/api",
      accessToken: "rahasia-kediri",
    });

    expect(await storeByCode(admin, "JTM-04")).toMatchObject({
      name: "Sentosa Mart Kediri",
      regionName: "Jawa Timur",
      status: "not_connected",
      storeSystemUrl: "https://kediri.toko.example/api",
      hasAccessToken: true,
      canChangeRegion: true,
    });
  });

  it("refuses a duplicate code, a missing token or an address that is not http(s)", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const jatim = await regionByName(admin, "Jawa Timur");
    const valid = {
      code: "JTM-04",
      name: "Sentosa Mart Kediri",
      regionId: jatim.id,
      storeSystemUrl: "https://kediri.toko.example/api",
      accessToken: "rahasia-kediri",
    };

    await expect(addStore(ctx, admin, { ...valid, code: "JTM-01" })).rejects.toThrow(ValidationError);
    await expect(addStore(ctx, admin, { ...valid, accessToken: "" })).rejects.toThrow(ValidationError);
    await expect(addStore(ctx, admin, { ...valid, storeSystemUrl: "ftp://kediri" })).rejects.toThrow(
      ValidationError,
    );
    await expect(addStore(ctx, admin, { ...valid, regionId: 999 })).rejects.toThrow(ValidationError);
  });
});

describe("the access token", () => {
  it("is never returned after saving, and a blank token on edit keeps the old one", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const jatim = await regionByName(admin, "Jawa Timur");
    const { id } = await addStore(ctx, admin, {
      code: "JTM-04",
      name: "Sentosa Mart Kediri",
      regionId: jatim.id,
      storeSystemUrl: "https://kediri.toko.example/api",
      accessToken: "rahasia-kediri-1",
    });

    await updateStore(ctx, admin, id, {
      name: "Sentosa Mart Kediri Kota",
      storeSystemUrl: "https://kediri.toko.example/v2",
      accessToken: "",
    });
    await updateStore(ctx, admin, id, {
      name: "Sentosa Mart Kediri Kota",
      storeSystemUrl: "https://kediri.toko.example/v2",
      accessToken: "rahasia-kediri-2",
    });

    const everything = JSON.stringify([
      await listStoresForAdmin(ctx, admin),
      await listRegionsForAdmin(ctx, admin),
      await getAdminHome(ctx, admin),
    ]);
    expect(everything).not.toContain("rahasia-kediri");
    expect(await storeByCode(admin, "JTM-04")).toMatchObject({
      name: "Sentosa Mart Kediri Kota",
      storeSystemUrl: "https://kediri.toko.example/v2",
      hasAccessToken: true,
    });
  });
});

describe("a Store's Region", () => {
  it("can change while the Store is Not Connected", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const store = await storeByCode(admin, "JKT-03");
    const jabar = await regionByName(admin, "Jawa Barat");

    await changeStoreRegion(ctx, admin, store.id, jabar.id);

    expect((await storeByCode(admin, "JKT-03")).regionName).toBe("Jawa Barat");
  });

  it("cannot change once the Store is no longer Not Connected", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const store = await storeByCode(admin, "JKT-03");
    const jabar = await regionByName(admin, "Jawa Barat");
    await deactivateStore(ctx, admin, store.id);

    await expect(changeStoreRegion(ctx, admin, store.id, jabar.id)).rejects.toThrow(ValidationError);
    expect(await storeByCode(admin, "JKT-03")).toMatchObject({
      regionName: "Jabodetabek",
      canChangeRegion: false,
    });
  });
});

describe("the Admin home", () => {
  it("shows the share of active Stores that are connected, Not Connected Stores counting against it", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });

    expect((await getAdminHome(ctx, admin)).stores).toEqual({
      active: 9,
      connected: 0,
      notConnected: 9,
      deactivated: 0,
      connectedShare: 0,
    });
  });

  it("leaves Deactivated Stores out of the connected percentage", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    await deactivateStore(ctx, admin, (await storeByCode(admin, "JKT-01")).id);

    expect((await getAdminHome(ctx, admin)).stores).toMatchObject({
      active: 8,
      notConnected: 8,
      deactivated: 1,
    });
  });

  it("warns about every Region with no active Regional Manager", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
    await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
    const leaving = await givenUser(ctx, { role: "regional_manager", region: "Jawa Timur" });
    await disableUser(ctx, admin, leaving.id);

    expect((await getAdminHome(ctx, admin)).regionsWithoutRegionalManager.map((r) => r.name)).toEqual([
      "Jabodetabek",
      "Jawa Timur",
    ]);
  });
});

describe("Region and Store administration", () => {
  it("is refused as not found for every role but the Admin", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const store = await storeByCode(admin, "JKT-01");
    const region = await regionByName(admin, "Jawa Barat");
    const others = [
      await givenUser(ctx, { role: "bi_lead" }),
      await givenUser(ctx, { role: "bi_analyst" }),
      await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" }),
      await givenUser(ctx, { role: "store_manager", store: "JKT-01" }),
    ];
    for (const user of others) {
      await expect(listStoresForAdmin(ctx, user)).rejects.toThrow(NotFoundError);
      await expect(listRegionsForAdmin(ctx, user)).rejects.toThrow(NotFoundError);
      await expect(getAdminHome(ctx, user)).rejects.toThrow(NotFoundError);
      await expect(createRegion(ctx, user, { name: "Baru" })).rejects.toThrow(NotFoundError);
      await expect(renameRegion(ctx, user, region.id, { name: "Baru" })).rejects.toThrow(NotFoundError);
      await expect(deactivateStore(ctx, user, store.id)).rejects.toThrow(NotFoundError);
      await expect(changeStoreRegion(ctx, user, store.id, region.id)).rejects.toThrow(NotFoundError);
      await expect(
        updateStore(ctx, user, store.id, { name: "X", storeSystemUrl: "https://x.example", accessToken: "" }),
      ).rejects.toThrow(NotFoundError);
    }
  });
});
