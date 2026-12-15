import { describe, expect, it } from "vitest";

import { addBusinessDays, businessDayOf } from "@/lib/business-day";

import { salesOfDay, storeProfile } from "./generator";

describe("The simulated sales generator", () => {
  it("gives the same lines for the same Store and Business Day", () => {
    expect(salesOfDay("JKT-01", "2026-12-15")).toEqual(salesOfDay("JKT-01", "2026-12-15"));
    expect(salesOfDay("JKT-01", "2026-12-15")).not.toEqual(salesOfDay("JKT-02", "2026-12-15"));
  });

  it("produces about 200 transactions a day averaging 3 lines, within opening hours", () => {
    const days = Array.from({ length: 28 }, (_, i) => addBusinessDays("2026-11-01", i));
    const lines = days.flatMap((day) => salesOfDay("JTM-01", day));
    const transactions = new Set(lines.map((l) => l.transactionNo));
    const sales = lines.filter((l) => l.type === "sale");

    expect(transactions.size / days.length).toBeGreaterThan(170);
    expect(transactions.size / days.length).toBeLessThan(260);
    expect(sales.length / transactions.size).toBeGreaterThan(2.6);
    expect(sales.length / transactions.size).toBeLessThan(3.4);
    const hours = lines.map((l) => (new Date(l.time).getUTCHours() + 7) % 24);
    expect(Math.min(...hours)).toBeGreaterThanOrEqual(7);
    expect(Math.max(...hours)).toBeLessThan(22);
    expect(lines.every((l) => businessDayOf(new Date(l.time)) >= "2026-11-01")).toBe(true);
  });

  it("includes returns, voids that cancel a line, and Member Sales", () => {
    const lines = Array.from({ length: 14 }, (_, i) => salesOfDay("JBR-01", addBusinessDays("2026-12-01", i))).flat();

    const returns = lines.filter((l) => l.type === "return");
    const voids = lines.filter((l) => l.type === "void");
    expect(returns.length).toBeGreaterThan(0);
    expect(returns.every((l) => l.netAmount < 0 && l.quantity < 0)).toBe(true);
    expect(voids.length).toBeGreaterThan(0);
    for (const v of voids) {
      const cancelled = lines.find(
        (l) => l.transactionNo === v.transactionNo && l.type === "sale" && l.netAmount === -v.netAmount && l.productCode === v.productCode,
      );
      expect(cancelled).toBeDefined();
    }
    const memberShare = lines.filter((l) => l.memberCardNo).length / lines.length;
    expect(memberShare).toBeGreaterThan(0.3);
    expect(memberShare).toBeLessThan(0.5);
  });

  it("sells only the about 150 products the Store carries", () => {
    const profile = storeProfile("JKT-03");
    const sold = new Set(salesOfDay("JKT-03", "2026-12-15").map((l) => l.productCode));

    expect(profile.carriedProductCodes).toHaveLength(150);
    expect([...sold].every((code) => profile.carriedProductCodes.includes(code))).toBe(true);
  });

  it("keeps only a share of the day's transactions under a sales drop, from the same lines", () => {
    const usual = salesOfDay("JKT-01", "2026-12-15");
    const dropped = salesOfDay("JKT-01", "2026-12-15", { salesDrop: { businessDay: "2026-12-15", multiplier: 0.6 } });
    const transactions = (lines: typeof usual) => new Set(lines.map((l) => l.transactionNo)).size;
    const net = (lines: typeof usual) => lines.reduce((sum, l) => sum + l.netAmount, 0);

    expect(transactions(dropped) / transactions(usual)).toBeGreaterThan(0.5);
    expect(transactions(dropped) / transactions(usual)).toBeLessThan(0.7);
    expect(net(dropped) / net(usual)).toBeLessThan(0.75);
    expect(salesOfDay("JKT-01", "2026-12-14", { salesDrop: { businessDay: "2026-12-15", multiplier: 0.6 } })).toEqual(
      salesOfDay("JKT-01", "2026-12-14"),
    );
    expect(dropped.every((line) => usual.some((u) => u.transactionNo === line.transactionNo && u.lineNo === line.lineNo && u.netAmount === line.netAmount))).toBe(true);
  });
});
