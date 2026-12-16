import { describe, expect, it } from "vitest";

import { ctx, outbox } from "@/test/context";
import { givenDemoLocations, givenUser, setPasswordToken } from "@/test/fixtures";

import { NotFoundError, ValidationError } from "./errors";
import { listRegionsWithStores } from "./locations";
import {
  changeUserAccess,
  createUser,
  disableUser,
  enableUser,
  getActingUser,
  listUsers,
  logIn,
  recordVisit,
  resendSetPasswordEmail,
  setPassword,
} from "./users";

async function regionId(name: string) {
  const admin = await givenUser(ctx, { role: "admin" });
  const regions = await listRegionsWithStores(ctx, admin);
  return regions.find((r) => r.name === name)!.id;
}

async function storeId(code: string) {
  const admin = await givenUser(ctx, { role: "admin" });
  const regions = await listRegionsWithStores(ctx, admin);
  return regions.flatMap((r) => r.stores).find((s) => s.code === code)!.id;
}

describe("creating a user", () => {
  it("emails a set-password link; the user sets a password and logs in", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });

    await createUser(ctx, admin, {
      name: "Rina Anggraini",
      email: "delivered+rina@resend.dev",
      role: "bi_analyst",
    });

    const mails = outbox.to("delivered+rina@resend.dev");
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe("Atur kata sandi akun Sentosa Mart");
    expect(mails[0].text).toContain("Rina Anggraini");
    expect(mails[0].text).toContain("BI analyst");

    const token = setPasswordToken(mails[0].text);
    expect(await setPassword(ctx, { token, newPassword: "kata-sandi-rina" })).toEqual({ ok: true });

    const login = await logIn(ctx, { email: "delivered+rina@resend.dev", password: "kata-sandi-rina" });
    expect(login).toMatchObject({
      ok: true,
      user: { name: "Rina Anggraini", role: "bi_analyst", scope: { kind: "all" } },
    });
  });

  it("keeps the user when the set-password email fails, so the Admin can send it again", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    outbox.failNext(1);

    const created = await createUser(ctx, admin, {
      name: "Rina Anggraini",
      email: "delivered+rina@resend.dev",
      role: "bi_analyst",
    });

    expect(created.setPasswordEmailSent).toBe(false);
    expect(outbox.to("delivered+rina@resend.dev")).toHaveLength(0);

    await resendSetPasswordEmail(ctx, admin, created.id);

    const [mail] = outbox.to("delivered+rina@resend.dev");
    expect(await setPassword(ctx, { token: setPasswordToken(mail.text), newPassword: "kata-sandi-rina" })).toEqual({
      ok: true,
    });
  });

  it("refuses a wrong password and an unknown set-password token", async () => {
    await givenDemoLocations(ctx);
    await givenUser(ctx, { role: "bi_lead", email: "delivered+dewi@resend.dev", password: "benar-sekali" });

    expect(await logIn(ctx, { email: "delivered+dewi@resend.dev", password: "salah-sekali" })).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await setPassword(ctx, { token: "not-a-token", newPassword: "kata-sandi-baru" })).toEqual({
      ok: false,
      reason: "invalid-link",
    });
  });

  it("gives a Regional Manager one Region and a Store Manager one Store", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });

    await createUser(ctx, admin, {
      name: "Bambang Setiawan",
      email: "delivered+bambang@resend.dev",
      role: "regional_manager",
      regionId: await regionId("Jawa Timur"),
    });
    await createUser(ctx, admin, {
      name: "Fajar Nugroho",
      email: "delivered+fajar@resend.dev",
      role: "store_manager",
      storeId: await storeId("JTM-01"),
    });

    const users = await listUsers(ctx, admin);
    expect(users.find((u) => u.name === "Bambang Setiawan")?.scope).toMatchObject({
      kind: "region",
      label: "Jawa Timur",
    });
    expect(users.find((u) => u.name === "Fajar Nugroho")?.scope).toMatchObject({
      kind: "store",
      label: "Sentosa Mart Darmo",
    });
  });

  it("refuses a Regional Manager without a Region and a Store Manager without a Store", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });

    await expect(
      createUser(ctx, admin, { name: "Tanpa Wilayah", email: "delivered+a@resend.dev", role: "regional_manager" }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createUser(ctx, admin, { name: "Tanpa Toko", email: "delivered+b@resend.dev", role: "store_manager" }),
    ).rejects.toThrow(ValidationError);
    expect(outbox.messages).toHaveLength(0);
  });

  it("refuses an email address that already has a user", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin", email: "delivered+admin@resend.dev" });

    await expect(
      createUser(ctx, admin, { name: "Kembar", email: "delivered+admin@resend.dev", role: "bi_analyst" }),
    ).rejects.toThrow(ValidationError);
  });
});

describe("the users page is for the Admin only", () => {
  it("refuses every other role as not found", async () => {
    await givenDemoLocations(ctx);
    const others = [
      await givenUser(ctx, { role: "bi_lead" }),
      await givenUser(ctx, { role: "bi_analyst" }),
      await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" }),
      await givenUser(ctx, { role: "store_manager", store: "JBR-01" }),
    ];
    for (const user of others) {
      await expect(listUsers(ctx, user)).rejects.toThrow(NotFoundError);
      await expect(
        createUser(ctx, user, { name: "X", email: "delivered+x@resend.dev", role: "bi_analyst" }),
      ).rejects.toThrow(NotFoundError);
      await expect(disableUser(ctx, user, others[0].id)).rejects.toThrow(NotFoundError);
      await expect(changeUserAccess(ctx, user, others[0].id, { role: "admin" })).rejects.toThrow(
        NotFoundError,
      );
    }
    expect(outbox.messages).toHaveLength(0);
  });
});

describe("changing a user's role", () => {
  it("clears any scope the new role cannot have", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const manager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });

    await changeUserAccess(ctx, admin, manager.id, { role: "bi_analyst", regionId: await regionId("Jawa Barat") });

    expect(await getActingUser(ctx, manager.id)).toMatchObject({
      role: "bi_analyst",
      scope: { kind: "all" },
    });
  });

  it("moves a Regional Manager to a Store and back to a Region", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const manager = await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat" });
    const store = await storeId("JKT-02");
    const region = await regionId("Jawa Timur");

    await changeUserAccess(ctx, admin, manager.id, { role: "store_manager", storeId: store, regionId: region });
    expect(await getActingUser(ctx, manager.id)).toMatchObject({
      role: "store_manager",
      scope: { kind: "store", storeId: store },
    });

    await changeUserAccess(ctx, admin, manager.id, { role: "regional_manager", regionId: region });
    expect(await getActingUser(ctx, manager.id)).toMatchObject({
      role: "regional_manager",
      scope: { kind: "region", regionId: region },
    });
  });

  it("refuses a Store Manager role without a Store", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const analyst = await givenUser(ctx, { role: "bi_analyst" });

    await expect(changeUserAccess(ctx, admin, analyst.id, { role: "store_manager" })).rejects.toThrow(
      ValidationError,
    );
    expect((await getActingUser(ctx, analyst.id))?.role).toBe("bi_analyst");
  });
});

describe("disabling a user", () => {
  it("keeps them from logging in and ends their access", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const analyst = await givenUser(ctx, {
      role: "bi_analyst",
      email: "delivered+rina@resend.dev",
      password: "kata-sandi-rina",
    });
    expect((await logIn(ctx, { email: "delivered+rina@resend.dev", password: "kata-sandi-rina" })).ok).toBe(
      true,
    );

    await disableUser(ctx, admin, analyst.id);

    expect(await logIn(ctx, { email: "delivered+rina@resend.dev", password: "kata-sandi-rina" })).toEqual({
      ok: false,
      reason: "disabled",
    });
    expect(await getActingUser(ctx, analyst.id)).toBeNull();
    expect((await listUsers(ctx, admin)).find((u) => u.id === analyst.id)?.disabled).toBe(true);
  });

  it("can be undone", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const analyst = await givenUser(ctx, {
      role: "bi_analyst",
      email: "delivered+rina@resend.dev",
      password: "kata-sandi-rina",
    });

    await disableUser(ctx, admin, analyst.id);
    await enableUser(ctx, admin, analyst.id);

    expect((await logIn(ctx, { email: "delivered+rina@resend.dev", password: "kata-sandi-rina" })).ok).toBe(
      true,
    );
  });

  it("does not let an Admin disable themselves", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });

    await expect(disableUser(ctx, admin, admin.id)).rejects.toThrow(ValidationError);
  });
});

describe("last visit", () => {
  it("is recorded per user and shown on the users list", async () => {
    await givenDemoLocations(ctx);
    const admin = await givenUser(ctx, { role: "admin" });
    const analyst = await givenUser(ctx, { role: "bi_analyst" });

    expect((await listUsers(ctx, admin)).find((u) => u.id === analyst.id)?.lastVisitAt).toBeNull();

    await recordVisit(ctx, analyst.id, new Date("2026-12-12T03:00:00Z"));
    await recordVisit(ctx, analyst.id, new Date("2026-12-14T09:30:00Z"));

    expect((await listUsers(ctx, admin)).find((u) => u.id === analyst.id)?.lastVisitAt).toEqual(
      new Date("2026-12-14T09:30:00Z"),
    );
  });
});

describe("sign-up", () => {
  it("does not exist: a visitor cannot create an account", async () => {
    const response = await ctx.auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ name: "Tamu", email: "delivered+tamu@resend.dev", password: "kata-sandi-tamu" }),
      }),
    );

    expect(response.ok).toBe(false);
    expect(await logIn(ctx, { email: "delivered+tamu@resend.dev", password: "kata-sandi-tamu" })).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});
