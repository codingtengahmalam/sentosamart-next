/**
 * The simulated Store System's data, generated deterministically from the
 * Store code and the Business Day, so the same demo can be shown twice
 * (spec #1, user story 34). Stock and Members build on the same Store profile.
 */
import {
  businessDayOf,
  businessDaysBetween,
  startOfBusinessDay,
  weekdayOf,
  type BusinessDay,
} from "@/lib/business-day";
import { demoCatalog } from "@/lib/monitoring/seed-catalog";
import type { SaleLine } from "@/lib/store-system/contract";

import { otherStoreCode, shoppersOn, VISITING_SHARE } from "./members";
import { createRandom, hashSeed, shuffled, type Random } from "./random";

/** Share of each opening hour (07:00–21:59 WIB) in a day's transactions: a morning bump and an evening peak. */
const HOURLY_CURVE = [3, 4, 5, 6, 7, 8, 7, 6, 6, 7, 9, 11, 10, 7, 4] as const;
const OPENING_HOUR = 7;
/** Lines per transaction, 1 to 5, averaging 3. */
export const LINE_COUNT_WEIGHTS = [15, 20, 30, 20, 15] as const;
const WEEKDAY_FACTOR = [1.25, 0.95, 0.95, 0.95, 1, 1.1, 1.25] as const;

const MEMBER_SHARE = 0.4;
const RETURN_SHARE = 0.015;
const VOID_SHARE = 0.03;
const CARRIED_SHARE = 0.75;

export type GeneratorOptions = {
  /**
   * Multiplies the number of transactions per day (default 1 ≈ 200). Tests use
   * a small scale so a 90-day first Pull stays fast; the rules do not change.
   */
  scale?: number;
  /**
   * The "sales drop" scenario: on this Business Day the Store makes only
   * `multiplier` of its usual transactions. The others simply do not happen;
   * the rest are unchanged.
   */
  salesDrop?: SalesDrop;
};

export type SalesDrop = { businessDay: BusinessDay; multiplier: number };

export type StoreProfile = {
  code: string;
  /** Transactions on an ordinary weekday before day-to-day noise. */
  baseTransactions: number;
  /** About 150 of the 200 catalog products. */
  carriedProductCodes: string[];
};

const catalog = demoCatalog();

/** A product's shelf price in Rupiah, the same at every Store: 2.500 to 95.000, rounded to 500. */
export function productPrice(productCode: string): number {
  const random = createRandom(hashSeed(`price|${productCode}`));
  return Math.round((2_500 + random.next() ** 2 * 92_500) / 500) * 500;
}

export function storeProfile(code: string): StoreProfile {
  const random = createRandom(hashSeed(`store|${code}`));
  const baseTransactions = random.int(170, 230);
  const carriedCount = Math.round(catalog.length * CARRIED_SHARE);
  const carriedProductCodes = shuffled(
    catalog.map((p) => p.code),
    random,
  )
    .slice(0, carriedCount)
    .sort();
  return { code, baseTransactions, carriedProductCodes };
}

const profiles = new Map<string, StoreProfile>();
export function cachedProfile(code: string): StoreProfile {
  let profile = profiles.get(code);
  if (!profile) {
    profile = storeProfile(code);
    profiles.set(code, profile);
  }
  return profile;
}

/**
 * The card of a Member shopping in a transaction: usually one of the Store's
 * own Members, sometimes a Member of another Store. Null before any Member
 * could shop. The visit draw has its own seed so it leaves the day's stream alone.
 */
function memberOf(storeCode: string, day: BusinessDay, transactionNo: string, random: Random): string | null {
  const pick = random.next();
  const visit = createRandom(hashSeed(`visit|${transactionNo}`));
  const homeStore = visit.chance(VISITING_SHARE) ? (otherStoreCode(storeCode, visit) ?? storeCode) : storeCode;
  const shoppers = shoppersOn(homeStore, day);
  return shoppers.length === 0 ? null : shoppers[Math.floor(pick * shoppers.length)].cardNo;
}

/**
 * Every sale line of one Store on one Business Day, in time order. Sales,
 * returns (negative quantity and amount) and voids (a line that cancels an
 * earlier line of the same transaction).
 */
export function salesOfDay(storeCode: string, day: BusinessDay, options: GeneratorOptions = {}): SaleLine[] {
  const profile = cachedProfile(storeCode);
  const random = createRandom(hashSeed(`sales|${storeCode}|${day}`));
  const noise = 0.9 + random.next() * 0.2;
  const count = Math.max(
    1,
    Math.round(profile.baseTransactions * WEEKDAY_FACTOR[weekdayOf(day)] * noise * (options.scale ?? 1)),
  );
  const dayStart = startOfBusinessDay(day).getTime();

  const times = Array.from({ length: count }, () => {
    const hour = OPENING_HOUR + random.weighted(HOURLY_CURVE);
    return dayStart + (hour * 3600 + random.int(0, 3599)) * 1000;
  }).sort((a, b) => a - b);

  const compactDay = day.replaceAll("-", "");
  const lines: SaleLine[] = [];
  times.forEach((time, index) => {
    const transactionNo = `${storeCode}-${compactDay}-${String(index + 1).padStart(4, "0")}`;
    const iso = new Date(time).toISOString();
    const memberCardNo = random.chance(MEMBER_SHARE) ? memberOf(storeCode, day, transactionNo, random) : null;
    const pickProduct = () => profile.carriedProductCodes[random.int(0, profile.carriedProductCodes.length - 1)];

    if (random.chance(RETURN_SHARE)) {
      const productCode = pickProduct();
      lines.push({
        transactionNo,
        lineNo: 1,
        time: iso,
        type: "return",
        productCode,
        quantity: -1,
        netAmount: -productPrice(productCode),
        memberCardNo,
      });
      return;
    }

    const lineCount = 1 + random.weighted(LINE_COUNT_WEIGHTS);
    const sold: SaleLine[] = [];
    for (let lineNo = 1; lineNo <= lineCount; lineNo++) {
      const productCode = pickProduct();
      const quantity = random.chance(0.8) ? 1 : random.int(2, 3);
      const discounted = random.chance(0.1);
      const gross = productPrice(productCode) * quantity;
      const netAmount = discounted ? Math.round((gross * 0.9) / 100) * 100 : gross;
      sold.push({ transactionNo, lineNo, time: iso, type: "sale", productCode, quantity, netAmount, memberCardNo });
    }
    lines.push(...sold);
    if (random.chance(VOID_SHARE)) {
      const voided = sold[random.int(0, sold.length - 1)];
      lines.push({
        ...voided,
        lineNo: sold.length + 1,
        type: "void",
        quantity: -voided.quantity,
        netAmount: -voided.netAmount,
      });
    }
  });
  const drop = options.salesDrop;
  if (!drop || drop.businessDay !== day || drop.multiplier >= 1) return lines;
  return lines.filter((line) => createRandom(hashSeed(`drop|${line.transactionNo}`)).next() < drop.multiplier);
}

/** Sale lines with time after `since` and up to `until`, never after `asOf` ("now"). */
export function salesBetween(
  storeCode: string,
  window: { since: Date; until: Date; asOf: Date },
  options: GeneratorOptions = {},
): SaleLine[] {
  const end = Math.min(window.until.getTime(), window.asOf.getTime());
  const start = window.since.getTime();
  if (end <= start) return [];
  const days = businessDaysBetween(businessDayOf(window.since), businessDayOf(new Date(end)));
  return days.flatMap((day) =>
    salesOfDay(storeCode, day, options).filter((line) => {
      const time = Date.parse(line.time);
      return time > start && time <= end;
    }),
  );
}

/** The Store's own Net Sales total per Business Day, counting lines up to `asOf`. */
export function dailyTotals(
  storeCode: string,
  range: { from: BusinessDay; to: BusinessDay; asOf: Date },
  options: GeneratorOptions = {},
): { businessDay: BusinessDay; netSales: number }[] {
  const asOf = range.asOf.getTime();
  const lastDay = businessDayOf(range.asOf) < range.to ? businessDayOf(range.asOf) : range.to;
  if (lastDay < range.from) return [];
  return businessDaysBetween(range.from, lastDay).map((businessDay) => ({
    businessDay,
    netSales: salesOfDay(storeCode, businessDay, options)
      .filter((line) => Date.parse(line.time) <= asOf)
      .reduce((sum, line) => sum + line.netAmount, 0),
  }));
}

