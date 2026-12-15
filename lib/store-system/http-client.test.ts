import { describe, expect, it } from "vitest";

import { handleSimulatorRequest } from "@/lib/simulator/http";
import { createSimulator } from "@/lib/simulator/simulator";

import { StoreSystemError } from "./contract";
import { httpStoreSystems } from "./http-client";

// Contract test: the HTTP client reads the simulator's routes, as the app does.
const simulator = createSimulator({ accessToken: "token-uji", scale: 0.1 });
const BASE = "http://localhost:3000/api/sim/stores";

/** Hands each request to the simulator's route handler, as Next.js would for /api/sim/stores/[...path]. */
const http = httpStoreSystems({
  fetch: async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname.slice("/api/sim/stores/".length).split("/");
    return handleSimulatorRequest(simulator, request, path);
  },
});

const asOf = new Date("2026-12-15T10:00:00Z"); // 17:00 WIB
const window = { since: new Date("2026-12-14T17:00:00Z"), asOf };

describe("The HTTP Store System client against the simulator's routes", () => {
  it("reads the sales lines the Store System holds", async () => {
    const store = http({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01`, accessToken: "token-uji" });

    const lines = await store.salesLines(window);

    expect(lines.length).toBeGreaterThan(0);
    expect(lines).toEqual(await simulator.storeSystem("JKT-01", "token-uji").salesLines(window));
    expect(lines.every((l) => Date.parse(l.time) > window.since.getTime() && Date.parse(l.time) <= asOf.getTime())).toBe(true);
  });

  it("reads the daily Net Sales totals", async () => {
    const store = http({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01/`, accessToken: "token-uji" });

    const days = await store.dailyNetSales({ from: "2026-12-13", to: "2026-12-15", asOf });

    expect(days.map((d) => d.businessDay)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15"]);
    expect(days).toEqual(
      await simulator.storeSystem("JKT-01", "token-uji").dailyNetSales({ from: "2026-12-13", to: "2026-12-15", asOf }),
    );
  });

  it("reads the current stock per Batch", async () => {
    const store = http({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01`, accessToken: "token-uji" });

    const batches = await store.stockBatches({ asOf });

    expect(batches.length).toBeGreaterThan(0);
    expect(batches).toEqual(await simulator.storeSystem("JKT-01", "token-uji").stockBatches({ asOf }));
    expect(batches.every((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.expiryDate) && Number.isInteger(b.quantity))).toBe(true);
  });

  it("reads every Member, then only the Members added or changed since a moment", async () => {
    const store = http({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01`, accessToken: "token-uji" });
    const direct = simulator.storeSystem("JKT-01", "token-uji");

    const all = await store.members({ since: null, asOf });
    const recent = await store.members({ since: new Date("2026-11-01T00:00:00Z"), asOf });

    expect(all.length).toBeGreaterThan(150);
    expect(all).toEqual(await direct.members({ since: null, asOf }));
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.length).toBeLessThan(all.length);
    expect(recent).toEqual(await direct.members({ since: new Date("2026-11-01T00:00:00Z"), asOf }));
  });

  it("fails with the Store System's answer when the token is wrong", async () => {
    const store = http({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01`, accessToken: "salah" });

    const error = await store.salesLines(window).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(StoreSystemError);
    expect(error).toMatchObject({ status: 401 });
  });

  it("fails when the Store System cannot be reached", async () => {
    const unreachable = httpStoreSystems({
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    });
    const store = unreachable({ code: "JKT-01", storeSystemUrl: `${BASE}/JKT-01`, accessToken: "token-uji" });

    await expect(store.salesLines(window)).rejects.toThrow("Sistem toko tidak bisa dihubungi");
  });
});
