import {
  StoreSystemError,
  type DailyNetSales,
  type Member,
  type SaleLine,
  type StockBatch,
  type StoreSystem,
  type StoreSystemConnector,
} from "./contract";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 30_000;

/** The contract over HTTP. `fetch` is injectable so the contract test can reach the simulator's routes in-process. */
export function httpStoreSystems(options: { fetch?: Fetch; timeoutMs?: number } = {}): StoreSystemConnector {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;

  return ({ storeSystemUrl, accessToken }): StoreSystem => {
    const base = storeSystemUrl.replace(/\/+$/, "");

    async function get<T>(path: string, params: Record<string, string>): Promise<T> {
      const url = `${base}${path}?${new URLSearchParams(params)}`;
      let response: Response;
      try {
        response = await doFetch(url, {
          headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
        });
      } catch (error) {
        const reason = error instanceof Error && error.name === "TimeoutError" ? "tidak merespons" : "tidak bisa dihubungi";
        throw new StoreSystemError(`Sistem toko ${reason}`);
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new StoreSystemError(
          `Sistem toko menjawab ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
          response.status,
        );
      }
      try {
        return (await response.json()) as T;
      } catch {
        throw new StoreSystemError("Jawaban sistem toko bukan JSON");
      }
    }

    return {
      async salesLines({ since, until, asOf }) {
        const body = await get<{ lines: SaleLine[] }>("/sales", {
          since: since.toISOString(),
          until: (until ?? asOf).toISOString(),
          asOf: asOf.toISOString(),
        });
        if (!Array.isArray(body?.lines)) throw new StoreSystemError("Jawaban penjualan tidak sesuai kontrak");
        return body.lines;
      },
      async dailyNetSales({ from, to, asOf }) {
        const body = await get<{ days: DailyNetSales[] }>("/sales/daily", { from, to, asOf: asOf.toISOString() });
        if (!Array.isArray(body?.days)) throw new StoreSystemError("Jawaban total harian tidak sesuai kontrak");
        return body.days;
      },
      async stockBatches({ asOf }) {
        const body = await get<{ batches: StockBatch[] }>("/stock", { asOf: asOf.toISOString() });
        if (!Array.isArray(body?.batches)) throw new StoreSystemError("Jawaban stok tidak sesuai kontrak");
        return body.batches;
      },
      async members({ since, asOf }) {
        const params: Record<string, string> = { asOf: asOf.toISOString() };
        if (since) params.since = since.toISOString();
        const body = await get<{ members: Member[] }>("/members", params);
        if (!Array.isArray(body?.members)) throw new StoreSystemError("Jawaban member tidak sesuai kontrak");
        return body.members;
      },
    };
  };
}
