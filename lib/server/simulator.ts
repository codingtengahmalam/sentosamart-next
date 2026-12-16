import "server-only";

import { readConfig } from "@/lib/config";
import { createSimulator, type Simulator } from "@/lib/simulator/simulator";

const globalForSimulator = globalThis as unknown as { simulator?: Simulator };

/** The app's simulated Store System, or null when the simulator setting is off. */
export function appSimulator(): Simulator | null {
  const config = readConfig();
  if (!config.simulatorEnabled) return null;
  globalForSimulator.simulator ??= createSimulator({ accessToken: config.simulatorAccessToken });
  return globalForSimulator.simulator;
}
