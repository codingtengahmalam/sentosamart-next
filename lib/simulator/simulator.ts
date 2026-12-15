import type { StoreSystem, StoreSystemConnector } from "@/lib/store-system/contract";
import { StoreSystemError } from "@/lib/store-system/contract";

import type { BusinessDay } from "@/lib/business-day";

import { dailyTotals, salesBetween, type GeneratorOptions, type SalesDrop } from "./generator";
import { membersBetween } from "./members";
import { stockAt } from "./stock";

export { DEFAULT_SIMULATOR_ACCESS_TOKEN } from "./constants";

export type SimulatorOptions = GeneratorOptions & {
  /** The token the simulated Store Systems accept. */
  accessToken: string;
};

/**
 * The simulated Store System of every Store code (ADR 0002). Answers the
 * contract the way a real Store System would, including refusing a wrong
 * access token.
 */
export type Simulator = {
  /** The Store System of one Store, after checking the token it was called with. */
  storeSystem(storeCode: string, accessToken: string): StoreSystem;
  /** Demo scenarios, held in memory until cleared (spec #1, user stories 35–37). */
  scenarios: SimulatorScenarios;
};

export type OutOfStockScenario = { storeCode: string; productCode: string };
export type SalesDropScenario = SalesDrop & { storeCode: string };

export type SimulatorScenarios = {
  /** Forces a product Out of Stock at a Store: its Batches report nothing until cleared. */
  forceOutOfStock(storeCode: string, productCode: string): void;
  /** Clears it: the product is back to its usual stock (a restock). */
  clearOutOfStock(storeCode: string, productCode: string): void;
  outOfStock(): OutOfStockScenario[];
  /** The Store System stops responding: every request fails until it responds again. */
  stopResponding(storeCode: string): void;
  respondAgain(storeCode: string): void;
  notResponding(): string[];
  /** On one Business Day the Store makes only `multiplier` (0–1) of its usual transactions. */
  dropSales(storeCode: string, businessDay: BusinessDay, multiplier: number): void;
  clearSalesDrop(storeCode: string): void;
  salesDrops(): SalesDropScenario[];
  /** Clears every scenario. */
  reset(): void;
};

function createScenarios(): SimulatorScenarios {
  const outOfStock = new Map<string, Set<string>>();
  const silent = new Set<string>();
  const drops = new Map<string, SalesDrop>();
  return {
    dropSales(storeCode, businessDay, multiplier) {
      drops.set(storeCode, { businessDay, multiplier: Math.min(1, Math.max(0, multiplier)) });
    },
    clearSalesDrop(storeCode) {
      drops.delete(storeCode);
    },
    salesDrops: () =>
      [...drops.entries()].map(([storeCode, drop]) => ({ storeCode, ...drop })).sort((a, b) => a.storeCode.localeCompare(b.storeCode)),
    stopResponding(storeCode) {
      silent.add(storeCode);
    },
    respondAgain(storeCode) {
      silent.delete(storeCode);
    },
    notResponding: () => [...silent].sort(),
    forceOutOfStock(storeCode, productCode) {
      const products = outOfStock.get(storeCode) ?? new Set();
      products.add(productCode);
      outOfStock.set(storeCode, products);
    },
    clearOutOfStock(storeCode, productCode) {
      outOfStock.get(storeCode)?.delete(productCode);
    },
    outOfStock: () =>
      [...outOfStock.entries()]
        .flatMap(([storeCode, products]) => [...products].map((productCode) => ({ storeCode, productCode })))
        .sort((a, b) => a.storeCode.localeCompare(b.storeCode) || a.productCode.localeCompare(b.productCode)),
    reset() {
      outOfStock.clear();
      silent.clear();
      drops.clear();
    },
  };
}

export function createSimulator(options: SimulatorOptions): Simulator {
  const generator: GeneratorOptions = { scale: options.scale };
  const scenarios = createScenarios();
  return {
    scenarios,
    storeSystem(storeCode, accessToken) {
      const salesOptions = (): GeneratorOptions => ({
        ...generator,
        salesDrop: scenarios.salesDrops().find((d) => d.storeCode === storeCode),
      });
      const authorize = () => {
        if (scenarios.notResponding().includes(storeCode)) throw new StoreSystemError("Sistem toko tidak merespons", 503);
        if (accessToken !== options.accessToken) throw new StoreSystemError("Token akses ditolak", 401);
      };
      return {
        async salesLines({ since, until, asOf }) {
          authorize();
          return salesBetween(storeCode, { since, until: until ?? asOf, asOf }, salesOptions());
        },
        async dailyNetSales({ from, to, asOf }) {
          authorize();
          return dailyTotals(storeCode, { from, to, asOf }, salesOptions());
        },
        async stockBatches({ asOf }) {
          authorize();
          const outOfStock = new Set(
            scenarios.outOfStock().filter((s) => s.storeCode === storeCode).map((s) => s.productCode),
          );
          return stockAt(storeCode, asOf, { ...generator, outOfStock });
        },
        async members(window) {
          authorize();
          return membersBetween(storeCode, window);
        },
      };
    },
  };
}

/** Connects monitoring straight to the simulator, without HTTP (tests and scripts). */
export function inProcessStoreSystems(simulator: Simulator): StoreSystemConnector {
  return ({ code, accessToken }) => simulator.storeSystem(code, accessToken);
}
