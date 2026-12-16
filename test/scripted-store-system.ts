import type { Member, SaleLine, StockBatch, StoreSystemConnector } from "@/lib/store-system/contract";

export type ScriptedStore = {
  members?: Member[];
  lines?: SaleLine[];
  /** The Store's stock per Batch at a moment (empty when left out). */
  stock?: (asOf: Date) => StockBatch[];
};

/**
 * Store Systems that answer the contract from data a test writes down, for
 * rules that need exact Members and sales rather than the simulator's.
 * Windows are applied the way the contract says.
 */
export function scriptedStoreSystems(stores: Record<string, ScriptedStore>): StoreSystemConnector {
  return ({ code }) => {
    const data = stores[code] ?? {};
    return {
      async salesLines({ since, until, asOf }) {
        const end = Math.min((until ?? asOf).getTime(), asOf.getTime());
        return (data.lines ?? []).filter((l) => Date.parse(l.time) > since.getTime() && Date.parse(l.time) <= end);
      },
      async dailyNetSales() {
        return [];
      },
      async stockBatches({ asOf }) {
        return data.stock?.(asOf) ?? [];
      },
      async members() {
        return data.members ?? [];
      },
    };
  };
}

let transaction = 0;

/** One sale (or return) line at a time in WIB, e.g. `"2026-12-10 12:00"`. */
export function line(
  wib: string,
  netAmount: number,
  options: { card?: string; type?: SaleLine["type"]; productCode?: string } = {},
): SaleLine {
  transaction += 1;
  const type = options.type ?? "sale";
  return {
    transactionNo: `T${transaction}`,
    lineNo: 1,
    time: new Date(`${wib.replace(" ", "T")}:00+07:00`).toISOString(),
    type,
    productCode: options.productCode ?? "SM00001",
    quantity: type === "sale" ? 1 : -1,
    netAmount,
    memberCardNo: options.card ?? null,
  };
}
