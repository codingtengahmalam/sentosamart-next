/**
 * The simulated Store System's stock, derived from its own sales: every
 * carried product is restocked to a par level on its own delivery cycle
 * (06:00 WIB), and what was sold since comes off the oldest Batch first.
 * Deterministic for a Store code and an instant, like the sales.
 */
import { addBusinessDays, businessDayOf, startOfBusinessDay, type BusinessDay } from "@/lib/business-day";
import type { ProductCategory } from "@/lib/monitoring/catalog";
import { demoCatalog } from "@/lib/monitoring/seed-catalog";
import type { StockBatch } from "@/lib/store-system/contract";

import { cachedProfile, salesOfDay, type GeneratorOptions } from "./generator";
import { createRandom, hashSeed } from "./random";

const DAY_MS = 86_400_000;
const DELIVERY_HOUR = 6;
/** Mean lines per transaction × mean quantity per line (see the sales generator). */
const UNITS_PER_TRANSACTION = 3 * 1.3;
/** Par covers a busy day's demand over a delivery cycle, with room to spare. */
const PAR_COVER = 1.25 * 1.5;

/** Shelf life in days, by category: dairy is short, household goods last years. */
const SHELF_LIFE: Record<ProductCategory, [number, number]> = {
  "Susu dan olahan": [7, 14],
  "Makanan ringan": [21, 120],
  Minuman: [60, 270],
  Sembako: [45, 365],
  "Kebutuhan rumah": [365, 730],
  "Perawatan diri": [365, 730],
  Lainnya: [90, 365],
};

const categories = new Map(demoCatalog().map((p) => [p.code, p.category]));

type ProductStockProfile = { cycleDays: number; phase: number; shelfLifeDays: number; par: number };

function productProfile(storeCode: string, productCode: string, options: GeneratorOptions): ProductStockProfile {
  const random = createRandom(hashSeed(`stock|${storeCode}|${productCode}`));
  const store = cachedProfile(storeCode);
  const cycleDays = random.int(2, 7);
  const [shortest, longest] = SHELF_LIFE[categories.get(productCode) ?? "Lainnya"];
  const dailyUnits =
    (store.baseTransactions * (options.scale ?? 1) * UNITS_PER_TRANSACTION) / store.carriedProductCodes.length;
  return {
    cycleDays,
    phase: random.int(0, cycleDays - 1),
    shelfLifeDays: random.int(shortest, longest),
    par: Math.ceil(dailyUnits * PAR_COVER * cycleDays) + 6,
  };
}

const dayNumber = (day: BusinessDay) => Math.round(startOfBusinessDay(day).getTime() / DAY_MS);
const deliveryAt = (day: BusinessDay) => new Date(startOfBusinessDay(day).getTime() + DELIVERY_HOUR * 3_600_000);

/** The latest delivery at or before `asOf`. */
function lastDelivery(profile: ProductStockProfile, asOf: Date): BusinessDay {
  let day = businessDayOf(asOf);
  if (deliveryAt(day) > asOf) day = addBusinessDays(day, -1);
  while ((dayNumber(day) + profile.phase) % profile.cycleDays !== 0) day = addBusinessDays(day, -1);
  return day;
}

const compact = (day: BusinessDay) => day.slice(2).replaceAll("-", "");

/**
 * Stock per Batch of one Store at `asOf`: at most two Batches per product
 * (what was left from the previous delivery, then the latest one). Expired
 * Batches have been written off. Products in `outOfStock` have no stock.
 */
export function stockAt(
  storeCode: string,
  asOf: Date,
  options: GeneratorOptions & { outOfStock?: ReadonlySet<string> } = {},
): StockBatch[] {
  const store = cachedProfile(storeCode);
  const products = store.carriedProductCodes.map((code) => {
    const profile = productProfile(storeCode, code, options);
    const latest = lastDelivery(profile, asOf);
    return { code, profile, latest, previous: addBusinessDays(latest, -profile.cycleDays) };
  });

  // Units sold per product, from the earliest previous delivery up to asOf.
  const earliest = products.reduce((min, p) => (p.previous < min ? p.previous : min), businessDayOf(asOf));
  const sold = new Map<string, { time: number; quantity: number }[]>();
  for (let day = earliest; day <= businessDayOf(asOf); day = addBusinessDays(day, 1)) {
    for (const line of salesOfDay(storeCode, day, options)) {
      const time = Date.parse(line.time);
      if (time > asOf.getTime()) break;
      const list = sold.get(line.productCode) ?? [];
      list.push({ time, quantity: line.quantity });
      sold.set(line.productCode, list);
    }
  }
  const soldBetween = (code: string, from: Date, to: Date) =>
    Math.max(
      0,
      (sold.get(code) ?? [])
        .filter((s) => s.time > from.getTime() && s.time <= to.getTime())
        .reduce((sum, s) => sum + s.quantity, 0),
    );

  const today = businessDayOf(asOf);
  const batches: StockBatch[] = [];
  for (const { code, profile, latest, previous } of products) {
    if (options.outOfStock?.has(code)) continue;
    // What is left from the previous delivery, unless it would expire before the next one: then it is written off now.
    const keepsLeftover = addBusinessDays(previous, profile.shelfLifeDays) > addBusinessDays(latest, profile.cycleDays);
    const left = keepsLeftover
      ? Math.max(0, profile.par - soldBetween(code, deliveryAt(previous), deliveryAt(latest)))
      : 0;
    const since = soldBetween(code, deliveryAt(latest), asOf);
    const candidates = [
      { day: previous, quantity: Math.max(0, left - since) },
      { day: latest, quantity: Math.max(0, profile.par - left - Math.max(0, since - left)) },
    ];
    for (const { day, quantity } of candidates) {
      const expiryDate = addBusinessDays(day, profile.shelfLifeDays);
      if (quantity === 0 || expiryDate < today) continue;
      batches.push({ batchNo: `${code}-${compact(day)}`, productCode: code, quantity, expiryDate });
    }
  }
  return batches;
}
