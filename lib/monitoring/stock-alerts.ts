import { eq } from "drizzle-orm";

import { alerts, products, regions, stores } from "@/lib/db/schema";
import { renderEmail } from "@/lib/email/layout";
import { formatNumber, formatTimeWib, weekdayName } from "@/lib/format";

import { deliverAlert, regionalManagersOf } from "./alerts";
import type { MonitoringContext, ReferenceTime } from "./context";
import { unitsSold } from "./units-sold";

/**
 * Emails a Stockout Alert (board 12, "Stok habis") to every Regional Manager
 * of the Store's Region. With no Regional Manager the Alert stays recorded
 * and nobody is emailed.
 */
export async function sendStockoutAlert(
  ctx: MonitoringContext,
  alertId: number,
  storeId: number,
  productId: number,
  referenceTime: ReferenceTime,
): Promise<void> {
  const [found] = await ctx.db
    .select({
      storeName: stores.name,
      regionId: stores.regionId,
      regionName: regions.name,
      productName: products.name,
    })
    .from(stores)
    .innerJoin(regions, eq(regions.id, stores.regionId))
    .innerJoin(products, eq(products.id, productId))
    .where(eq(stores.id, storeId));
  const sold = (await unitsSold(ctx, storeId, [productId], referenceTime)).get(productId);
  const weekday = weekdayName(referenceTime);
  const details = {
    soldToday: sold?.today ?? 0,
    weekdayAverage: sold?.weekdayAverage ?? null,
  };
  await ctx.db.update(alerts).set({ details }).where(eq(alerts.id, alertId));

  const recipients = await regionalManagersOf(ctx, found.regionId);
  const link = new URL("/stok", ctx.appUrl);
  link.searchParams.set("toko", String(storeId));
  await deliverAlert(ctx, alertId, recipients, (recipient) =>
    renderEmail({
      to: [recipient.email],
      subject: `[Stok habis] ${found.productName} di ${found.storeName}`,
      badge: { label: "Stok habis", tone: "negative" },
      title: `${found.productName} habis di ${found.storeName}`,
      intro: `Stok menyentuh nol pukul ${formatTimeWib(referenceTime)}.`,
      rows: [
        { label: "Toko", value: found.storeName },
        { label: "Wilayah", value: found.regionName },
        { label: "Terjual hari ini", value: formatNumber(details.soldToday) },
        ...(details.weekdayAverage === null
          ? []
          : [{ label: `Rata-rata terjual per ${weekday}`, value: formatNumber(details.weekdayAverage) }]),
      ],
      action: { label: "Lihat stok toko", href: link.toString() },
      footnote: "Alert ini tidak dikirim ulang sampai stok terisi lagi.",
    }),
  );
}
