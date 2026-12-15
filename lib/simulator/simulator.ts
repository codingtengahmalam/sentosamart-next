import type { StoreSystem, StoreSystemConnector } from "@/lib/store-system/contract";
import { StoreSystemError } from "@/lib/store-system/contract";

import { dailyTotals, salesBetween, type GeneratorOptions } from "./generator";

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
};

export function createSimulator(options: SimulatorOptions): Simulator {
  const generator: GeneratorOptions = { scale: options.scale };
  return {
    storeSystem(storeCode, accessToken) {
      const authorize = () => {
        if (accessToken !== options.accessToken) throw new StoreSystemError("Token akses ditolak", 401);
      };
      return {
        async salesLines({ since, until, asOf }) {
          authorize();
          return salesBetween(storeCode, { since, until: until ?? asOf, asOf }, generator);
        },
        async dailyNetSales({ from, to, asOf }) {
          authorize();
          return dailyTotals(storeCode, { from, to, asOf }, generator);
        },
      };
    },
  };
}

/** Connects monitoring straight to the simulator, without HTTP (tests and scripts). */
export function inProcessStoreSystems(simulator: Simulator): StoreSystemConnector {
  return ({ code, accessToken }) => simulator.storeSystem(code, accessToken);
}
