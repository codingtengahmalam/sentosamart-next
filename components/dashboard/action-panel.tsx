import { ActionCallout, ActionCalloutGrid } from "@/components/widgets/action-callout"
import { Panel } from "@/components/widgets/panel"
import { formatDelta, formatNumber, formatTime } from "@/lib/format"
import type { SalesDropToday } from "@/lib/monitoring/alert-history"
import type { StockOverview } from "@/lib/monitoring/stock"

export type DataCompleteness = {
  /** Connected Stores shown. */
  connected: number
  /** Of those, Stores with an open Late Period. */
  late: number
  latestSalesPull: Date | null
  /** Where "Cek status data toko" goes; only all-Store roles have the page. */
  statusHref?: string
}

/**
 * "Perlu tindakan" (boards 01, 13, 14): red for products Out of Stock, amber
 * for Late Stores (or green when every Store's data is complete), blue for
 * today's Sales Drops, amber for Batches Expiring Soon. Hidden when there is
 * nothing to show.
 */
export function ActionPanel({
  overview,
  storeManager,
  data,
  salesDrops = [],
}: {
  overview: StockOverview
  storeManager: boolean
  data?: DataCompleteness
  /** Today's Sales Drops, biggest first. */
  salesDrops?: SalesDropToday[]
}) {
  const { outOfStock, expiringSoon } = overview
  const showData = data !== undefined && data.connected > 0
  const [worst] = salesDrops
  if (outOfStock.products === 0 && expiringSoon.batches === 0 && !showData && !worst) return null
  return (
    <Panel title="Perlu tindakan">
      <ActionCalloutGrid>
        {outOfStock.products > 0 && (
          <ActionCallout
            tone="negative"
            value={`${formatNumber(outOfStock.products)} produk`}
            description={
              storeManager
                ? "Stok habis · minta kiriman sebelum toko buka"
                : `Stok habis di ${formatNumber(outOfStock.stores)} toko · restock sebelum toko buka`
            }
            link={{ label: storeManager ? "Lihat produk" : "Tinjau stok habis", href: "/stok" }}
          />
        )}
        {showData &&
          (data.late > 0 ? (
            <ActionCallout
              tone="warning"
              value={storeManager ? "Data telat" : `${formatNumber(data.late)} toko`}
              description="Data telat lebih dari 2 jam · angka hari ini belum lengkap"
              link={data.statusHref ? { label: "Cek status data toko", href: data.statusHref } : undefined}
            />
          ) : (
            !storeManager && (
              <ActionCallout
                tone="positive"
                value={`${formatNumber(data.connected)} / ${formatNumber(data.connected)} toko`}
                description={`Data lengkap${data.latestSalesPull ? ` · tarik terakhir ${formatTime(data.latestSalesPull)}` : ""}`}
                link={{ label: "Lihat penjualan toko", href: "/penjualan" }}
              />
            )
          ))}
        {worst && (
          <ActionCallout
            tone="info"
            value={storeManager ? "Penjualan turun" : `${formatNumber(salesDrops.length)} toko`}
            description={
              storeManager
                ? `${formatDelta(worst.change)} dari rata-rata hari yang sama · sampai jam yang sama`
                : `Turun 20% atau lebih · ${worst.storeName} ${formatDelta(worst.change)}`
            }
            link={{
              label: "Telusuri penjualan",
              href: salesDrops.length === 1 && !storeManager ? `/penjualan?toko=${worst.storeId}` : "/penjualan",
            }}
          />
        )}
        {expiringSoon.batches > 0 && (
          <ActionCallout
            tone="warning"
            value={`${formatNumber(expiringSoon.batches)} batch`}
            description={
              storeManager
                ? "Kedaluwarsa dalam 7 hari · pasang diskon"
                : `Kedaluwarsa dalam 7 hari di ${formatNumber(expiringSoon.stores)} toko`
            }
            link={{ label: "Lihat batch", href: "/stok?tab=kedaluwarsa" }}
          />
        )}
      </ActionCalloutGrid>
    </Panel>
  )
}
