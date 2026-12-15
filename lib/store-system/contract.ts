/**
 * The contract every Store System exposes to monitoring (spec #1, ADR 0002).
 * Monitoring only reads. Every request carries the Reference Time as `asOf`;
 * a real Store System may ignore it, the simulator treats it as "now".
 *
 * HTTP shape (relative to the Store's Store System address, JSON, with
 * `Authorization: Bearer <access token>`):
 * - `GET /sales?since=<ISO>&until=<ISO>&asOf=<ISO>` → `{ lines: SaleLine[] }`
 * - `GET /sales/daily?from=<YYYY-MM-DD>&to=<YYYY-MM-DD>&asOf=<ISO>` → `{ days: DailyNetSales[] }`
 * - `GET /stock?asOf=<ISO>` → `{ batches: StockBatch[] }`
 * - `GET /members?since=<ISO>&asOf=<ISO>` → `{ members: Member[] }` (`since` left out for every Member)
 */

export type SaleLineType = "sale" | "return" | "void";

/** One line of a transaction. Identified by Store + transaction number + line number. */
export type SaleLine = {
  transactionNo: string;
  lineNo: number;
  /** ISO 8601 instant. */
  time: string;
  type: SaleLineType;
  productCode: string;
  /** Negative for returns and voids. */
  quantity: number;
  /** Rupiah, including PPN, after discounts. Negative for returns and voids. */
  netAmount: number;
  memberCardNo: string | null;
};

/** The Store System's own Net Sales total for one Business Day, up to `asOf`. */
export type DailyNetSales = { businessDay: string; netSales: number };

/**
 * Current stock of one Batch: one product at one Store sharing an expiry
 * date. A product with no stock may be listed with quantity 0 or left out.
 */
export type StockBatch = {
  batchNo: string;
  productCode: string;
  quantity: number;
  /** `YYYY-MM-DD`. */
  expiryDate: string;
};

/**
 * A Member registered at this Store (their Home Store). A Member's last
 * purchase is not sent: monitoring derives it from Member Sales at any Store.
 */
export type Member = {
  cardNo: string;
  name: string;
  phone: string;
  /** `YYYY-MM-DD`. */
  joinDate: string;
  homeStoreCode: string;
};

export type SalesWindow = {
  /** Lines strictly after this instant. */
  since: Date;
  /**
   * Lines up to and including this instant; defaults to `asOf`. Lets monitoring
   * fetch a long history in pieces. A Store System that ignores it returns
   * more lines, which is harmless because lines are upserted.
   */
  until?: Date;
  asOf: Date;
};

export interface StoreSystem {
  salesLines(window: SalesWindow): Promise<SaleLine[]>;
  dailyNetSales(range: { from: string; to: string; asOf: Date }): Promise<DailyNetSales[]>;
  /** Stock per Batch as of `asOf`. */
  stockBatches(at: { asOf: Date }): Promise<StockBatch[]>;
  /** Members added or changed after `since`, or every Member when `since` is null. */
  members(window: { since: Date | null; asOf: Date }): Promise<Member[]>;
}

/** How monitoring reaches one Store's Store System. */
export type StoreSystemAddress = { code: string; storeSystemUrl: string; accessToken: string };

/** Opens the Store System of a Store; the app uses HTTP, tests use the simulator in-process. */
export type StoreSystemConnector = (store: StoreSystemAddress) => StoreSystem;

/** The Store System answered with an error, or could not be reached. */
export class StoreSystemError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "StoreSystemError";
  }
}
