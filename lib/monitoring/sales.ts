import { and, between, eq, sql } from "drizzle-orm";

import { businessDaysBetween, type BusinessDay } from "@/lib/business-day";
import { saleLines } from "@/lib/db/schema";

import type { ActingUser, MonitoringContext } from "./context";
import { requireVisibleStore } from "./scope";

/** Net Sales of one Store per Business Day, every day of the range (0 when nothing was sold). */
export async function dailyNetSales(
  ctx: MonitoringContext,
  user: ActingUser,
  storeId: number,
  range: { from: BusinessDay; to: BusinessDay },
): Promise<{ businessDay: BusinessDay; netSales: number }[]> {
  await requireVisibleStore(ctx, user, storeId);
  const rows = await ctx.db
    .select({
      businessDay: saleLines.businessDay,
      netSales: sql<string>`sum(${saleLines.netAmount})`.mapWith(Number),
    })
    .from(saleLines)
    .where(and(eq(saleLines.storeId, storeId), between(saleLines.businessDay, range.from, range.to)))
    .groupBy(saleLines.businessDay);
  const byDay = new Map(rows.map((r) => [r.businessDay, r.netSales]));
  return businessDaysBetween(range.from, range.to).map((businessDay) => ({
    businessDay,
    netSales: byDay.get(businessDay) ?? 0,
  }));
}
