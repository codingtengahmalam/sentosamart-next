import { describe, expect, it } from "vitest";

import { ctx, outbox } from "@/test/context";
import { givenUser } from "@/test/fixtures";

import { seedDemoData, seedDemoUsers } from "./seed";
import { listUsers, logIn } from "./users";

describe("seedDemoUsers", () => {
  it("creates one user per role, a Regional Manager per Region and a Store Manager, who can log in", async () => {
    await seedDemoData(ctx);
    await seedDemoUsers(ctx, { password: "sentosa-demo", email: (label) => `delivered+${label}@resend.dev` });

    const admin = await givenUser(ctx, { role: "admin" });
    const users = (await listUsers(ctx, admin)).filter((u) => u.id !== admin.id);
    expect(users.map((u) => [u.email, u.role, u.scope.label]).sort()).toEqual([
      ["delivered+admin@resend.dev", "admin", "Semua lokasi"],
      ["delivered+bi-analyst@resend.dev", "bi_analyst", "Semua lokasi"],
      ["delivered+bi-lead@resend.dev", "bi_lead", "Semua lokasi"],
      ["delivered+rm-jabodetabek@resend.dev", "regional_manager", "Jabodetabek"],
      ["delivered+rm-jawa-barat@resend.dev", "regional_manager", "Jawa Barat"],
      ["delivered+rm-jawa-timur@resend.dev", "regional_manager", "Jawa Timur"],
      ["delivered+sm-jtm-01@resend.dev", "store_manager", "Sentosa Mart Darmo"],
    ]);
    expect((await logIn(ctx, { email: "delivered+rm-jawa-barat@resend.dev", password: "sentosa-demo" })).ok).toBe(true);
    expect(outbox.messages).toHaveLength(0);
  });

  it("can run twice without duplicating users", async () => {
    await seedDemoData(ctx);
    const options = { password: "sentosa-demo", email: (label: string) => `delivered+${label}@resend.dev` };
    await seedDemoUsers(ctx, options);
    await seedDemoUsers(ctx, options);

    const admin = await givenUser(ctx, { role: "admin" });
    expect(await listUsers(ctx, admin)).toHaveLength(8);
  });
});
