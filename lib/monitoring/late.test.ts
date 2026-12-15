import { describe, expect, it } from "vitest";

import { ctx, outbox, simulator } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";

import { checkLateStores, lateStores, listDataStatus } from "./late";
import { pullEverything, pullSales, type PullTarget } from "./pulls";
import { salesSummary } from "./sales";
import { deactivateStore, listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026, 10:00 WIB. */
const T0 = new Date("2026-12-15T03:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

async function givenStores() {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  return { admin, id };
}

const pullAll = (target: PullTarget, time: Date) => pullEverything(ctx, target, time);
const lateAlertsTo = (email: string) => outbox.to(email).filter((m) => m.subject.startsWith("[Data telat]"));
const lateCodes = async () =>
  (await listDataStatus(ctx, ALL_STORES_READER)).filter((s) => s.status === "late").map((s) => s.storeCode);

describe("The Late Store check", () => {
  it("opens one Late Period for a Store that stopped responding and emails every BI Lead once", async () => {
    const { id } = await givenStores();
    const dewi = await givenUser(ctx, { role: "bi_lead", name: "Dewi" });
    const arif = await givenUser(ctx, { role: "bi_lead", name: "Arif" });
    const rm = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    await pullAll({ storeId: id("JKT-01") }, T0);
    simulator.scenarios.stopResponding("JKT-01");
    await pullAll({ storeId: id("JKT-01") }, at(30));
    await pullAll({ storeId: id("JKT-01") }, at(60));

    expect((await checkLateStores(ctx, at(120))).filter((r) => r.late)).toEqual([]);
    const results = await checkLateStores(ctx, at(121));

    expect(results.filter((r) => r.opened).map((r) => r.storeCode)).toEqual(["JKT-01"]);
    expect(await lateCodes()).toEqual(["JKT-01"]);
    expect(outbox.to(dewi.email)).toHaveLength(1);
    expect(outbox.to(arif.email)).toHaveLength(1);
    // The Regional Manager may get a Sales Drop Alert from these Pulls, never a Late Store one.
    expect(lateAlertsTo(rm.email)).toHaveLength(0);
    const [email] = outbox.to(dewi.email);
    expect(email.subject).toBe("[Data telat] Sentosa Mart Kemang tidak bisa ditarik sejak 10.00");
    expect(email.text).toContain("Data Sentosa Mart Kemang telat lebih dari 2 jam");
    expect(email.text).toMatch(/Percobaan gagal: 6 kali/);
    expect(email.text).toContain("Sistem toko tidak merespons");
    expect(email.text).toContain("http://localhost:3000/status-data");

    const again = await checkLateStores(ctx, at(180));
    expect(again.filter((r) => r.opened)).toEqual([]);
    expect(outbox.messages.filter((m) => m.subject.startsWith("[Data telat]"))).toHaveLength(2);
  });

  it("closes the Late Period with the Pull that brings the Store back within 2 hours, without an email", async () => {
    const { id } = await givenStores();
    await givenUser(ctx, { role: "bi_lead" });
    await pullAll({ storeId: id("JKT-01") }, T0);
    simulator.scenarios.stopResponding("JKT-01");
    await checkLateStores(ctx, at(150));
    expect(outbox.messages).toHaveLength(1);

    simulator.scenarios.respondAgain("JKT-01");
    await pullSales(ctx, { storeId: id("JKT-01") }, at(180));
    // Stock and Members are still from 10.00: still Late.
    expect(await lateCodes()).toEqual(["JKT-01"]);
    await pullAll({ storeId: id("JKT-01") }, at(181));

    expect(await lateCodes()).toEqual([]);
    expect((await lateStores(ctx, ALL_STORES_READER, {})).size).toBe(0);
    expect(outbox.messages).toHaveLength(1);
  });

  it("counts a kind never pulled from the moment the Store was connected", async () => {
    const { id } = await givenStores();
    const dewi = await givenUser(ctx, { role: "bi_lead" });
    await pullSales(ctx, { storeId: id("JKT-01") }, T0); // connects it; no stock or Member Pull yet

    expect((await checkLateStores(ctx, T0)).filter((r) => r.late)).toEqual([]);
    expect((await checkLateStores(ctx, at(120))).filter((r) => r.late)).toEqual([]);
    expect((await checkLateStores(ctx, at(121))).filter((r) => r.opened).map((r) => r.storeCode)).toEqual(["JKT-01"]);
    const [email] = outbox.to(dewi.email);
    expect(email.subject).toBe("[Data telat] Sentosa Mart Kemang tidak bisa ditarik sejak 10.00");
  });

  it("is not closed by a Pull or check at a Reference Time before the Late Period started", async () => {
    const { id } = await givenStores();
    await givenUser(ctx, { role: "bi_lead" });
    await pullAll({ storeId: id("JKT-01") }, T0);
    await checkLateStores(ctx, at(150));
    expect(await lateCodes()).toEqual(["JKT-01"]);

    await checkLateStores(ctx, at(60));
    await pullAll({ storeId: id("JKT-01") }, at(100));
    expect(await lateCodes()).toEqual(["JKT-01"]);

    await pullAll({ storeId: id("JKT-01") }, at(181));
    expect(await lateCodes()).toEqual([]);
  });

  it("does not mark a quiet Store with successful Pulls, a Not Connected Store or a Deactivated Store", async () => {
    const { admin, id } = await givenStores();
    const night = new Date("2026-12-15T16:00:00Z"); // 23:00 WIB, the Store is closed
    await pullAll({ storeId: id("JKT-02") }, night);
    const [quiet] = await pullAll({ storeId: id("JKT-02") }, new Date(night.getTime() + 90 * 60_000));
    expect(quiet.results[0].recordCount).toBe(0);
    await pullAll({ storeId: id("JBR-01") }, night);
    await deactivateStore(ctx, admin, id("JBR-01"));

    const results = await checkLateStores(ctx, new Date(night.getTime() + 210 * 60_000));

    expect(results.filter((r) => r.late)).toEqual([]);
    const status = await listDataStatus(ctx, ALL_STORES_READER);
    expect(status.find((s) => s.storeCode === "JTM-01")!.status).toBe("new");
    expect(status.find((s) => s.storeCode === "JKT-02")!.status).toBe("on_time");
    expect(status.map((s) => s.storeCode)).not.toContain("JBR-01");
  });
});

describe("The weekday baseline", () => {
  /** Makes JKT-01 Late on the same weekday `weeks` weeks before T0, from 11.01 to 12.00 WIB. */
  async function lateOnWeeksBack(id: number, weeks: number[]) {
    for (const week of [...weeks].sort((a, b) => b - a)) {
      const day = new Date(T0.getTime() - week * 7 * 86_400_000);
      const minutes = (m: number) => new Date(day.getTime() + m * 60_000);
      await pullAll({ storeId: id }, minutes(-60));
      simulator.scenarios.stopResponding("JKT-01");
      await checkLateStores(ctx, minutes(61));
      simulator.scenarios.respondAgain("JKT-01");
      await pullAll({ storeId: id }, minutes(120));
    }
    await pullAll({ storeId: id }, T0);
  }
  const comparisonAtT0 = () =>
    salesSummary(ctx, ALL_STORES_READER, { period: { choice: "hari-ini" }, now: T0, storeId: undefined });

  it("skips same weekdays with a Late Period and still compares with 4 others within 8 weeks", async () => {
    const { id } = await givenStores();
    await lateOnWeeksBack(id("JKT-01"), [1, 2, 3, 4]);

    expect((await comparisonAtT0()).comparison).not.toBeNull();
  });

  it("gives no comparison when fewer than 4 same weekdays in 8 weeks had no Late Period", async () => {
    const { id } = await givenStores();
    await lateOnWeeksBack(id("JKT-01"), [1, 2, 3, 4, 5]);

    expect((await comparisonAtT0()).comparison).toBeNull();
  });
});
