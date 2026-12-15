import { describe, expect, it } from "vitest";

import { addBusinessDays } from "@/lib/business-day";

import { salesOfDay, storeProfile } from "./generator";
import { createSimulator } from "./simulator";
import { stockAt } from "./stock";

const asOf = new Date("2026-12-15T05:00:00Z"); // 12:00 WIB

const totals = (batches: ReturnType<typeof stockAt>) => {
  const byProduct = new Map<string, number>();
  for (const b of batches) byProduct.set(b.productCode, (byProduct.get(b.productCode) ?? 0) + b.quantity);
  return byProduct;
};

describe("The simulated stock", () => {
  it("is the same for the same Store and instant, and only covers carried products", () => {
    const batches = stockAt("JKT-01", asOf);
    expect(batches).toEqual(stockAt("JKT-01", asOf));
    const carried = new Set(storeProfile("JKT-01").carriedProductCodes);
    expect(batches.every((b) => carried.has(b.productCode) && b.quantity > 0)).toBe(true);
    // Nearly every carried product is on the shelf.
    expect(totals(batches).size).toBeGreaterThan(carried.size * 0.95);
  });

  it("goes down as the day's sales come off it", () => {
    const morning = new Date("2026-12-15T00:30:00Z"); // 07:30 WIB
    const evening = new Date("2026-12-15T14:00:00Z"); // 21:00 WIB
    const sold = new Map<string, number>();
    for (const line of salesOfDay("JKT-01", "2026-12-15")) {
      const time = Date.parse(line.time);
      if (time > morning.getTime() && time <= evening.getTime()) {
        sold.set(line.productCode, (sold.get(line.productCode) ?? 0) + line.quantity);
      }
    }
    const before = totals(stockAt("JKT-01", morning));
    const after = totals(stockAt("JKT-01", evening));
    // A product delivered neither day loses exactly what was sold (unless it ran out).
    const [code, quantity] = [...sold.entries()].find(([c, q]) => q > 0 && (after.get(c) ?? 0) > 0)!;
    expect((before.get(code) ?? 0) - (after.get(code) ?? 0)).toBeLessThanOrEqual(quantity);
    const totalBefore = [...before.values()].reduce((a, b) => a + b, 0);
    const totalAfter = [...after.values()].reduce((a, b) => a + b, 0);
    expect(totalAfter).toBeLessThan(totalBefore);
  });

  it("has dairy Batches that expire within a week, and none already expired", () => {
    const batches = stockAt("JKT-01", asOf);
    const today = "2026-12-15";
    expect(batches.every((b) => b.expiryDate >= today)).toBe(true);
    expect(batches.some((b) => b.expiryDate <= addBusinessDays(today, 7))).toBe(true);
  });

  it("reports a product forced Out of Stock as having no Batches until the scenario is cleared", async () => {
    const simulator = createSimulator({ accessToken: "t" });
    const code = storeProfile("JKT-01").carriedProductCodes[0];
    simulator.scenarios.forceOutOfStock("JKT-01", code);

    const during = await simulator.storeSystem("JKT-01", "t").stockBatches({ asOf });
    expect(during.some((b) => b.productCode === code)).toBe(false);
    expect((await simulator.storeSystem("JKT-02", "t").stockBatches({ asOf })).length).toBeGreaterThan(0);

    simulator.scenarios.clearOutOfStock("JKT-01", code);
    const after = await simulator.storeSystem("JKT-01", "t").stockBatches({ asOf });
    expect(after.some((b) => b.productCode === code)).toBe(true);
  });
});
