/** The default access token every simulated Store System accepts (the seeder gives it to demo Stores). */
export const DEFAULT_SIMULATOR_ACCESS_TOKEN = "simulator-demo-token";

/**
 * The Store codes the demo seeds, which the simulator knows as "other Stores"
 * when a Member shops away from their Home Store.
 */
export const SIMULATED_STORE_CODES = [
  "JKT-01", "JKT-02", "JKT-03", "JBR-01", "JBR-02", "JBR-03", "JTM-01", "JTM-02", "JTM-03",
] as const;
