import { describe, expect, it } from "vitest";

import type { SaleLine } from "@/lib/store-system/contract";
import { ctx, outbox } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations, givenUser } from "@/test/fixtures";
import { line, scriptedStoreSystems, type ScriptedStore } from "@/test/scripted-store-system";

import { listAlerts } from "./alert-history";
import type { MonitoringContext } from "./context";
import { checkLateStores } from "./late";
import { pullEverything, pullSales } from "./pulls";
import { listStoresForAdmin } from "./stores-admin";

/** Tuesday 15 December 2026 at a WIB time, e.g. `at("10:00")`. */
const at = (time: string, day = "2026-12-15") => new Date(`${day}T${time}:00+07:00`);
/** The Tuesday `weeks` weeks before 15 December 2026. */
const tuesdayBefore = (weeks: number) => new Date(at("12:00").getTime() - weeks * 7 * 86_400_000).toISOString().slice(0, 10);
const TODAY = "2026-12-15";

/**
 * Sales of one Store: `usual` before 10.00 on each of the given earlier
 * Tuesdays (plus a big sale at 10.30 that a 10.00 comparison must ignore),
 * and `today` before 10.00 today.
 */
function tuesdays(usual: Record<number, number>, today: number): SaleLine[] {
  const earlier = Object.entries(usual).flatMap(([weeks, amount]) => {
    const day = tuesdayBefore(Number(weeks));
    return [line(`${day} 08:00`, amount / 2), line(`${day} 09:45`, amount / 2), line(`${day} 10:30`, 1_000_000)];
  });
  return [...earlier, line(`${TODAY} 09:30`, today)];
}

const fourWeeks = (amount: number) => ({ 1: amount, 2: amount, 3: amount, 4: amount });

async function givenScriptedStores(stores: Record<string, ScriptedStore>) {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin" });
  const all = await listStoresForAdmin(ctx, admin);
  const id = (code: string) => all.find((s) => s.code === code)!.id;
  const c: MonitoringContext = { ...ctx, storeSystems: scriptedStoreSystems(stores) };
  return { id, c };
}

const salesDrops = async () =>
  (await listAlerts(ctx, ALL_STORES_READER, { kind: "sales_drop" })).rows.map((a) => a.storeCode);

describe("The Sales Drop check at the end of a sales Pull", () => {
  it("from 10.00, evaluates each Store once per day and alerts each Regional Manager of the Region at 20% below the weekday baseline", async () => {
    const { id, c } = await givenScriptedStores({
      "JKT-01": { lines: tuesdays(fourWeeks(100_000), 80_000) }, // exactly 20% below
      "JKT-02": { lines: tuesdays(fourWeeks(100_000), 80_100) }, // 19.9% below
      "JBR-01": { lines: tuesdays(fourWeeks(100_000), 50_000) }, // Jawa Barat has no Regional Manager
    });
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Yohana" });
    const dian = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Dian" });
    const bambang = await givenUser(ctx, { role: "regional_manager", region: "Jawa Timur", name: "Bambang" });
    const biLead = await givenUser(ctx, { role: "bi_lead" });

    await pullSales(c, { allStores: true }, at("09:59"));
    expect(await salesDrops()).toEqual([]);
    expect(outbox.messages).toHaveLength(0);

    await pullSales(c, { allStores: true }, at("10:00"));

    expect((await salesDrops()).sort()).toEqual(["JBR-01", "JKT-01"]);
    expect(outbox.to(yohana.email)).toHaveLength(1);
    expect(outbox.to(dian.email)).toHaveLength(1);
    expect(outbox.to(bambang.email)).toHaveLength(0);
    expect(outbox.to(biLead.email)).toHaveLength(0);
    expect(outbox.messages).toHaveLength(2);
    const [email] = outbox.to(yohana.email);
    expect(email.subject).toBe("[Penjualan turun] Sentosa Mart Kemang ▼ 20,0% hari ini");
    expect(email.text).toContain("Penjualan Sentosa Mart Kemang turun 20,0%");
    expect(email.text).toContain("Penjualan sampai 10.00: Rp80.000");
    expect(email.text).toContain("Rata-rata Selasa sampai 10.00: Rp100.000");
    expect(email.text).toContain(`http://localhost:3000/penjualan?toko=${id("JKT-01")}`);
    expect(email.text).toContain("Alert ini dikirim sekali per toko per hari.");

    const [jabar] = (await listAlerts(ctx, ALL_STORES_READER, { kind: "sales_drop" })).rows.filter(
      (a) => a.storeCode === "JBR-01",
    );
    expect(jabar.recipients).toEqual([]);
    expect(jabar.salesDrop?.change).toBeCloseTo(-0.5);

    await pullSales(c, { allStores: true }, at("10:15"));
    expect(outbox.messages).toHaveLength(2);
    // Evaluated at most once per Store per Business Day: by 15.00 the usual Tuesday has
    // its 10.30 sale and Kelapa Gading would be far below, but it was already evaluated at 10.00.
    await pullSales(c, { allStores: true }, at("15:00"));
    expect((await salesDrops()).sort()).toEqual(["JBR-01", "JKT-01"]);
    expect(outbox.messages).toHaveLength(2);
    // The next Business Day is evaluated again.
    await pullSales(c, { allStores: true }, at("10:00", "2026-12-16"));
    expect(outbox.messages.length).toBeGreaterThanOrEqual(2);
  });

  it("skips a Late Store, and evaluates it at the first sales Pull after it caught up", async () => {
    const { id, c } = await givenScriptedStores({ "JKT-01": { lines: tuesdays(fourWeeks(100_000), 50_000) } });
    const yohana = await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek" });
    await pullSales(c, { storeId: id("JKT-01") }, at("07:00"));
    // Stock and Members were never pulled: 2 hours after it connected, the check marks the Store Late.
    await checkLateStores(c, at("09:01"));

    await pullSales(c, { storeId: id("JKT-01") }, at("10:00"));
    expect(await salesDrops()).toEqual([]);

    await pullEverything(c, { storeId: id("JKT-01") }, at("10:30"));
    await pullSales(c, { storeId: id("JKT-01") }, at("11:00"));
    expect(await salesDrops()).toEqual(["JKT-01"]);
    expect(outbox.to(yohana.email)).toHaveLength(1);
  });

  it("leaves days with a Late Period out of the baseline, and does not evaluate with fewer than 4 days", async () => {
    const { id, c } = await givenScriptedStores({
      // Counted with its Late Tuesday the baseline would be 87.500 and 80.000 no drop.
      "JKT-01": { lines: tuesdays({ 1: 50_000, 2: 100_000, 3: 100_000, 4: 100_000, 5: 100_000 }, 80_000) },
      // Only 3 Tuesdays without a Late Period.
      "JKT-02": { lines: tuesdays(fourWeeks(100_000), 10_000) },
    });
    const lateTuesday = tuesdayBefore(1);
    for (const code of ["JKT-01", "JKT-02"]) await pullEverything(c, { storeId: id(code) }, at("07:00", lateTuesday));
    await checkLateStores(c, at("09:01", lateTuesday));
    for (const code of ["JKT-01", "JKT-02"]) await pullEverything(c, { storeId: id(code) }, at("09:30", lateTuesday));

    await pullSales(c, { allStores: true }, at("10:00"));

    expect(await salesDrops()).toEqual(["JKT-01"]);
    const [alert] = (await listAlerts(ctx, ALL_STORES_READER, { kind: "sales_drop" })).rows;
    expect(alert.salesDrop).toMatchObject({ netSales: 80_000, baselineNetSales: 100_000 });
  });
});
