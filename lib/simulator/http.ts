import { StoreSystemError } from "@/lib/store-system/contract";

import type { Simulator } from "./simulator";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function instant(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Serves the Store System contract over HTTP for `/<store code>/sales`,
 * `/<store code>/sales/daily`, `/<store code>/stock` and `/<store code>/members` (the path after
 * `/api/sim/stores`).
 */
export async function handleSimulatorRequest(
  simulator: Simulator,
  request: Request,
  path: string[],
): Promise<Response> {
  if (request.method !== "GET") return json(405, { error: "Method not allowed" });
  const [storeCode, ...rest] = path;
  const route = rest.join("/");
  if (!storeCode || !["sales", "sales/daily", "stock", "members"].includes(route)) return json(404, { error: "Not found" });

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const params = new URL(request.url).searchParams;
  const asOf = instant(params.get("asOf"));
  if (!asOf) return json(400, { error: "asOf is required (ISO 8601)" });
  const store = simulator.storeSystem(decodeURIComponent(storeCode), token);

  try {
    if (route === "stock") return json(200, { batches: await store.stockBatches({ asOf }) });
    if (route === "members") {
      const sinceParam = params.get("since");
      const since = instant(sinceParam);
      if (sinceParam && !since) return json(400, { error: "since must be ISO 8601" });
      return json(200, { members: await store.members({ since, asOf }) });
    }
    if (route === "sales") {
      const since = instant(params.get("since"));
      if (!since) return json(400, { error: "since is required (ISO 8601)" });
      const until = instant(params.get("until")) ?? undefined;
      return json(200, { lines: await store.salesLines({ since, until, asOf }) });
    }
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    if (!DAY.test(from) || !DAY.test(to)) return json(400, { error: "from and to are required (YYYY-MM-DD)" });
    return json(200, { days: await store.dailyNetSales({ from, to, asOf }) });
  } catch (error) {
    if (error instanceof StoreSystemError) return json(error.status ?? 503, { error: error.message });
    throw error;
  }
}
