import { describe, expect, it } from "vitest";

import { addBusinessDays, businessDayOf } from "@/lib/business-day";
import { ctx, outbox, reportPdfs } from "@/test/context";
import { givenDemoLocations, givenUser } from "@/test/fixtures";

import type { ActingUser } from "./context";
import { NotFoundError, ValidationError } from "./errors";
import { pullSales } from "./pulls";
import {
  createScheduledReport,
  deleteScheduledReport,
  eligibleRecipients,
  listReportDeliveries,
  listScheduledReports,
  runDueReports,
  updateScheduledReport,
  type ScheduledReportInput,
} from "./scheduled-reports";
import { deactivateStore, listStoresForAdmin } from "./stores-admin";

/** A WIB moment, e.g. `at("2026-12-14 07:00")`. */
const at = (wib: string) => new Date(`${wib.replace(" ", "T")}:00+07:00`);

async function givenTeam() {
  await givenDemoLocations(ctx);
  const admin = await givenUser(ctx, { role: "admin", name: "Admin" });
  const stores = await listStoresForAdmin(ctx, admin);
  const storeId = (code: string) => stores.find((s) => s.code === code)!.id;
  const regionId = (name: string) => stores.find((s) => s.regionName === name)!.regionId;
  return {
    admin,
    storeId,
    regionId,
    biLead: await givenUser(ctx, { role: "bi_lead", name: "Dewi" }),
    analyst: await givenUser(ctx, { role: "bi_analyst", name: "Rina" }),
    rmJakarta: await givenUser(ctx, { role: "regional_manager", region: "Jabodetabek", name: "Yohana" }),
    rmBandung: await givenUser(ctx, { role: "regional_manager", region: "Jawa Barat", name: "Sri" }),
    smKemang: await givenUser(ctx, { role: "store_manager", store: "JKT-01", name: "Fajar" }),
  };
}

const names = (users: { name: string }[]) => users.map((u) => u.name).sort();

describe("Scheduled Reports", () => {
  it("offers and accepts only recipients whose Location Scope covers the Report's scope", async () => {
    const t = await givenTeam();
    const jakarta = { kind: "region", regionId: t.regionId("Jabodetabek") } as const;
    const kemang = { kind: "store", storeId: t.storeId("JKT-01") } as const;

    expect(names(await eligibleRecipients(ctx, t.biLead, { kind: "all" }))).toEqual(["Dewi", "Rina"]);
    expect(names(await eligibleRecipients(ctx, t.biLead, jakarta))).toEqual(["Dewi", "Rina", "Yohana"]);
    expect(names(await eligibleRecipients(ctx, t.biLead, kemang))).toEqual(["Dewi", "Fajar", "Rina", "Yohana"]);

    const input = (scope: ScheduledReportInput["scope"], recipients: ActingUser[]): ScheduledReportInput => ({
      name: "Penjualan harian",
      cadence: "daily",
      scope,
      recipientIds: recipients.map((u) => u.id),
    });
    await expect(createScheduledReport(ctx, t.biLead, input(jakarta, [t.rmBandung]))).rejects.toBeInstanceOf(ValidationError);
    await expect(createScheduledReport(ctx, t.biLead, input(jakarta, [t.smKemang]))).rejects.toBeInstanceOf(ValidationError);
    await expect(createScheduledReport(ctx, t.biLead, input({ kind: "all" }, [t.rmJakarta]))).rejects.toBeInstanceOf(ValidationError);
    await expect(createScheduledReport(ctx, t.biLead, input(jakarta, [t.admin]))).rejects.toBeInstanceOf(ValidationError);
    await expect(createScheduledReport(ctx, t.biLead, input(jakarta, []))).rejects.toBeInstanceOf(ValidationError);
    await expect(createScheduledReport(ctx, t.biLead, { ...input(jakarta, [t.biLead]), name: " " })).rejects.toBeInstanceOf(ValidationError);

    const id = await createScheduledReport(ctx, t.biLead, input(kemang, [t.smKemang, t.rmJakarta]));
    // Narrowing the scope can leave a recipient outside it.
    await expect(
      updateScheduledReport(ctx, t.biLead, id, input({ kind: "store", storeId: t.storeId("JKT-02") }, [t.smKemang])),
    ).rejects.toBeInstanceOf(ValidationError);
    await updateScheduledReport(ctx, t.biLead, id, { ...input(jakarta, [t.rmJakarta, t.analyst]), name: "Wilayah harian", cadence: "weekly" });

    const [row] = await listScheduledReports(ctx, t.biLead, at("2026-12-15 09:00"));
    expect(row).toMatchObject({ id, name: "Wilayah harian", cadence: "weekly", scopeLabel: "Jabodetabek", nextDue: "2026-12-21" });
    expect(names(row.recipients)).toEqual(["Rina", "Yohana"]);
  });

  it("can be managed by BI Leads only", async () => {
    const t = await givenTeam();
    const input: ScheduledReportInput = { name: "Harian", cadence: "daily", scope: { kind: "all" }, recipientIds: [t.biLead.id] };
    const id = await createScheduledReport(ctx, t.biLead, input);
    for (const user of [t.analyst, t.rmJakarta, t.smKemang, t.admin]) {
      for (const attempt of [
        () => createScheduledReport(ctx, user, input),
        () => updateScheduledReport(ctx, user, id, input),
        () => deleteScheduledReport(ctx, user, id),
        () => listScheduledReports(ctx, user, at("2026-12-15 09:00")),
        () => eligibleRecipients(ctx, user, { kind: "all" }),
        () => listReportDeliveries(ctx, user),
      ]) {
        await expect(attempt()).rejects.toBeInstanceOf(NotFoundError);
      }
    }
    await deleteScheduledReport(ctx, t.biLead, id);
    expect(await listScheduledReports(ctx, t.biLead, at("2026-12-15 09:00"))).toEqual([]);
    await expect(deleteScheduledReport(ctx, t.biLead, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("runs daily reports every day, weekly ones on Mondays and monthly ones on the 1st, each for its period, once", async () => {
    const t = await givenTeam();
    await pullSales(ctx, { allStores: true }, at("2026-12-14 06:00"));
    const make = (name: string, cadence: ScheduledReportInput["cadence"]) =>
      createScheduledReport(ctx, t.biLead, { name, cadence, scope: { kind: "all" }, recipientIds: [t.biLead.id, t.analyst.id] });
    await make("Harian", "daily");
    await make("Mingguan", "weekly");
    await make("Bulanan", "monthly");
    const periods = async (wib: string) =>
      (await runDueReports(ctx, at(wib))).map((r) => [r.reportName, r.period.from, r.period.to, r.outcome]);

    expect(await periods("2026-12-14 07:00")).toEqual([
      ["Harian", "2026-12-13", "2026-12-13", "sent"],
      ["Mingguan", "2026-12-07", "2026-12-13", "sent"],
    ]);
    expect(await periods("2026-12-01 07:00")).toEqual([
      ["Harian", "2026-11-30", "2026-11-30", "sent"],
      ["Bulanan", "2026-11-01", "2026-11-30", "sent"],
    ]);
    expect(await periods("2026-12-16 07:00")).toEqual([["Harian", "2026-12-15", "2026-12-15", "sent"]]);
    expect(reportPdfs.requests.map((r) => [r.range.from, r.range.to])).toEqual([
      ["2026-12-13", "2026-12-13"],
      ["2026-12-07", "2026-12-13"],
      ["2026-11-30", "2026-11-30"],
      ["2026-11-01", "2026-11-30"],
      ["2026-12-15", "2026-12-15"],
    ]);

    // One email per delivery, to every recipient, with the PDF attached.
    const [first] = outbox.messages;
    expect(first.to.sort()).toEqual([t.analyst.email, t.biLead.email].sort());
    expect(first.subject).toBe("Harian, Minggu 13 Des 2026");
    expect(first.attachments?.[0]).toMatchObject({ filename: "laporan-harian-2026-12-13.pdf", contentType: "application/pdf" });
    expect(first.attachments?.[0].content.subarray(0, 5).toString()).toBe("%PDF-");
    expect(first.text).toContain("Total penjualan");
    expect(outbox.messages).toHaveLength(5);

    // The same day again sends nothing new.
    expect(await periods("2026-12-14 09:30")).toEqual([
      ["Harian", "2026-12-13", "2026-12-13", "skipped"],
      ["Mingguan", "2026-12-07", "2026-12-13", "skipped"],
    ]);
    expect(outbox.messages).toHaveLength(5);
    const history = await listReportDeliveries(ctx, t.biLead);
    expect(history).toHaveLength(5);
    expect(history[0]).toMatchObject({ reportName: "Harian", status: "sent", periodFrom: "2026-12-15", recipientCount: 2 });
  });

  it("retries a failed send 3 times, then marks the Delivery Failed and emails every BI Lead", async () => {
    const t = await givenTeam();
    const otherLead = await givenUser(ctx, { role: "bi_lead", name: "Andi" });
    await createScheduledReport(ctx, t.biLead, {
      name: "Harian Jabodetabek",
      cadence: "daily",
      scope: { kind: "region", regionId: t.regionId("Jabodetabek") },
      recipientIds: [t.rmJakarta.id],
    });

    outbox.failNext(4);
    const [result] = await runDueReports(ctx, at("2026-12-16 07:00"));
    expect(result).toMatchObject({ outcome: "failed", attempts: 4 });
    expect(outbox.attempts).toBe(4 + 2); // 4 tries, then one failure email per BI Lead
    expect(outbox.to(t.rmJakarta.email)).toEqual([]);
    for (const lead of [t.biLead, otherLead]) {
      const [failure] = outbox.to(lead.email);
      expect(failure.subject).toBe("[Laporan gagal] Harian Jabodetabek, Selasa 15 Des 2026");
      expect(failure.text).toContain("Email service unavailable");
    }
    const [delivery] = await listReportDeliveries(ctx, t.biLead);
    expect(delivery).toMatchObject({ status: "failed", attempts: 4, failureReason: "Email service unavailable" });

    // A failed period is not "already sent": the next run tries it again.
    outbox.clear();
    outbox.failNext(2);
    const [retry] = await runDueReports(ctx, at("2026-12-16 08:00"));
    expect(retry).toMatchObject({ outcome: "sent", attempts: 3 });
    expect(outbox.to(t.rmJakarta.email)).toHaveLength(1);
    expect((await listReportDeliveries(ctx, t.biLead)).map((d) => d.status)).toEqual(["sent", "failed"]);
  });

  it("sends a deactivated Store's last periods, then stops its schedule; Region Reports keep sending", async () => {
    const t = await givenTeam();
    // Deactivation is stamped with the wall clock, so this test works from today's Business Day.
    const closedOn = businessDayOf(new Date());
    const morning = (day: string) => at(`${day} 07:00`);
    await pullSales(ctx, { allStores: true }, at(`${closedOn} 06:00`));
    const kemang = { kind: "store", storeId: t.storeId("JKT-01") } as const;
    await createScheduledReport(ctx, t.biLead, { name: "Kemang harian", cadence: "daily", scope: kemang, recipientIds: [t.smKemang.id] });
    await createScheduledReport(ctx, t.biLead, {
      name: "Jabodetabek harian",
      cadence: "daily",
      scope: { kind: "region", regionId: t.regionId("Jabodetabek") },
      recipientIds: [t.rmJakarta.id],
    });
    await deactivateStore(ctx, t.admin, t.storeId("JKT-01"));
    const run = async (day: string) => (await runDueReports(ctx, morning(day))).map((r) => [r.reportName, r.period.from, r.outcome]);

    // The closing day still has data: its daily Report is sent.
    const next = addBusinessDays(closedOn, 1);
    expect(await run(next)).toEqual([
      ["Kemang harian", closedOn, "sent"],
      ["Jabodetabek harian", closedOn, "sent"],
    ]);
    // Periods after it are no longer due for the Store; the Region's are.
    expect(await run(addBusinessDays(closedOn, 2))).toEqual([["Jabodetabek harian", next, "sent"]]);
    const kemangRow = (await listScheduledReports(ctx, t.biLead, at(`${addBusinessDays(closedOn, 2)} 09:00`))).find((r) => r.name === "Kemang harian");
    expect(kemangRow).toMatchObject({ scopeLabel: "Sentosa Mart Kemang (nonaktif)", nextDue: null });

    // And no new schedule can be made for it.
    await expect(
      createScheduledReport(ctx, t.biLead, { name: "Kemang lagi", cadence: "weekly", scope: kemang, recipientIds: [t.biLead.id] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
