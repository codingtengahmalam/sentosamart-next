import { ActionCallout, ActionCalloutGrid } from "@/components/widgets/action-callout"
import { Panel } from "@/components/widgets/panel"
import { formatNumber } from "@/lib/format"
import type { StockOverview } from "@/lib/monitoring/stock"

/**
 * "Perlu tindakan" (boards 01, 13, 14): red for products Out of Stock, amber
 * for Batches Expiring Soon. Hidden when there is nothing to act on.
 */
export function StockActionPanel({ overview, storeManager }: { overview: StockOverview; storeManager: boolean }) {
  const { outOfStock, expiringSoon } = overview
  if (outOfStock.products === 0 && expiringSoon.batches === 0) return null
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
