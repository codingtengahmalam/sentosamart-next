import { and, eq, inArray, lte, min, sql } from "drizzle-orm";

import { addBusinessDays, businessDayOf } from "@/lib/business-day";
import { saleLines } from "@/lib/db/schema";

import type { MonitoringContext } from "./context";

const SAME_WEEKDAYS = 4;

export type UnitsSold = {
  /** Units sold today up to `at` (returns and voids taken off). */
  today: number;
  /** Mean units sold on the 4 previous same weekdays (whole days); null with less history. */
  weekdayAverage: number | null;
};

/** Units sold per product at one Store: today so far, and on an average same weekday. */
export async function unitsSold(
  { db }: MonitoringContext,
  storeId: number,
  productIds: number[],
  at: Date,
): Promise<Map<number, UnitsSold>> {
  const result = new Map<number, UnitsSold>();
  if (productIds.length === 0) return result;
  const today = businessDayOf(at);
  const weekdays = Array.from({ length: SAME_WEEKDAYS }, (_, i) => addBusinessDays(today, -7 * (i + 1)));
  const [first] = await db
    .select({ day: min(saleLines.businessDay) })
    .from(saleLines)
    .where(eq(saleLines.storeId, storeId));
  const hasHistory = first?.day != null && first.day <= weekdays[weekdays.length - 1];

  const rows = await db
    .select({
      productId: saleLines.productId,
      businessDay: saleLines.businessDay,
      quantity: sql<string>`sum(${saleLines.quantity})`.mapWith(Number),
    })
    .from(saleLines)
    .where(
      and(
        eq(saleLines.storeId, storeId),
        inArray(saleLines.productId, productIds),
        inArray(saleLines.businessDay, [today, ...weekdays]),
        lte(saleLines.soldAt, at),
      ),
    )
    .groupBy(saleLines.productId, saleLines.businessDay);

  for (const productId of productIds) {
    const mine = rows.filter((r) => r.productId === productId);
    const past = mine.filter((r) => r.businessDay !== today).reduce((sum, r) => sum + r.quantity, 0);
    result.set(productId, {
      today: mine.find((r) => r.businessDay === today)?.quantity ?? 0,
      weekdayAverage: hasHistory ? Math.round(past / SAME_WEEKDAYS) : null,
    });
  }
  return result;
}
