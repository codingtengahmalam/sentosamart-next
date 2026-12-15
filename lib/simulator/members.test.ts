import { describe, expect, it } from "vitest";

import { businessDaysBetween } from "@/lib/business-day";

import { SIMULATED_STORE_CODES } from "./constants";
import { createSimulator } from "./simulator";

const simulator = createSimulator({ accessToken: "t" });
const asOf = new Date("2026-12-15T03:00:00Z");
const membersOf = (code: string, since: Date | null = null) =>
  simulator.storeSystem(code, "t").members({ since, asOf });

describe("The simulated Members", () => {
  it("number about 2,000 across the demo Stores, each registered at the Store that sends it", async () => {
    let total = 0;
    for (const code of SIMULATED_STORE_CODES) {
      const members = await membersOf(code);
      total += members.length;
      expect(members.every((m) => m.homeStoreCode === code)).toBe(true);
      expect(new Set(members.map((m) => m.cardNo)).size).toBe(members.length);
      expect(members.every((m) => m.joinDate <= "2026-12-15" && /^08\d{10}$/.test(m.phone) && m.name.length > 0)).toBe(true);
    }
    expect(total).toBeGreaterThan(1_800);
    expect(total).toBeLessThan(2_300);
  });

  it("gives the same Members twice, and since a moment only those who joined or changed after it", async () => {
    const all = await membersOf("JBR-02");
    expect(await membersOf("JBR-02")).toEqual(all);

    const since = new Date("2026-11-15T03:00:00Z");
    const recent = await membersOf("JBR-02", since);
    const joinedAfter = all.filter((m) => m.joinDate > "2026-11-15");
    expect(recent.length).toBeGreaterThanOrEqual(joinedAfter.length);
    expect(recent.length).toBeLessThan(all.length / 4);
    for (const m of joinedAfter) expect(recent).toContainEqual(m);
  });

  it("uses only card numbers of Members who joined earlier on its sale lines, mostly the Store's own", async () => {
    const days = businessDaysBetween("2026-11-01", "2026-12-14");
    const home = new Set((await membersOf("JTM-01")).map((m) => m.cardNo));
    const everyone = new Map<string, string>();
    for (const code of SIMULATED_STORE_CODES) for (const m of await membersOf(code)) everyone.set(m.cardNo, m.joinDate);

    const lines = await simulator
      .storeSystem("JTM-01", "t")
      .salesLines({ since: new Date("2026-10-31T17:00:00Z"), until: new Date("2026-12-14T16:59:59Z"), asOf });
    const cards = lines.filter((l) => l.memberCardNo !== null);
    expect(days.length).toBe(44);
    expect(cards.length).toBeGreaterThan(0);
    for (const line of cards) {
      expect(everyone.get(line.memberCardNo!)! < line.time.slice(0, 10)).toBe(true);
    }
    const visiting = cards.filter((l) => !home.has(l.memberCardNo!)).length / cards.length;
    expect(visiting).toBeGreaterThan(0.03);
    expect(visiting).toBeLessThan(0.15);
  });

  it("has Members who stopped shopping more than 60 days ago", async () => {
    const lines = await simulator
      .storeSystem("JKT-02", "t")
      .salesLines({ since: new Date("2026-10-15T17:00:00Z"), until: asOf, asOf });
    const shopped = new Set(lines.map((l) => l.memberCardNo));
    const members = await membersOf("JKT-02");
    const quiet = members.filter((m) => m.joinDate < "2026-10-16" && !shopped.has(m.cardNo)).length;
    expect(quiet / members.length).toBeGreaterThan(0.1);
    expect(quiet / members.length).toBeLessThan(0.4);
  });
});
