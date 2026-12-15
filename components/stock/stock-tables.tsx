import { CellTitle, DataTable, type Column } from "@/components/widgets/data-table"
import { EmptyState } from "@/components/widgets/states"
import { expiryTone, StatusPill } from "@/components/widgets/status-pill"
import { formatBusinessDay, formatMoment, formatNumber } from "@/lib/format"
import type { AlertDelivery, ExpiringBatchRow, OutOfStockRow } from "@/lib/monitoring/stock"

/** "Terkirim 23.14", "Gagal ke 1 penerima", "Tanpa penerima" (a Region with no Regional Manager). */
export function AlertDeliveryPill({ alert, now }: { alert: AlertDelivery; now: Date }) {
  switch (alert.status) {
    case "sent":
      return <StatusPill tone="positive">Terkirim {formatMoment(alert.raisedAt, now)}</StatusPill>
    case "failed":
      return <StatusPill tone="negative">Gagal ke {alert.failed} penerima</StatusPill>
    case "no_recipients":
      return (
        <StatusPill tone="neutral" title="Wilayah ini belum punya regional manager">
          Tanpa penerima
        </StatusPill>
      )
    case "none":
      return <span className="text-content-tertiary">–</span>
  }
}

/**
 * Products Out of Stock now. `full` is the Stok page (board 03), `compact`
 * the Ringkasan panel of BI and Regional Managers (board 13), `store` the
 * Store Manager's table with units sold per weekday (board 14).
 */
export function OutOfStockTable({
  rows,
  now,
  variant,
  weekday,
}: {
  rows: OutOfStockRow[]
  now: Date
  variant: "full" | "compact" | "store"
  weekday?: string
}) {
  const product: Column<OutOfStockRow> = {
    key: "product",
    header: "Produk",
    rowHeader: true,
    cell: (r) => <strong className="font-semibold">{r.productName}</strong>,
  }
  const since: Column<OutOfStockRow> = {
    key: "since",
    header: variant === "compact" ? "Sejak" : "Habis sejak",
    align: variant === "compact" ? "right" : undefined,
    cell: (r) => formatMoment(r.since, now),
  }
  const columns: Column<OutOfStockRow>[] =
    variant === "compact"
      ? [product, { key: "store", header: "Toko", cell: (r) => r.storeName }, since]
      : variant === "store"
        ? [
            product,
            since,
            {
              key: "average",
              header: `Terjual per ${weekday ?? "hari"}`,
              align: "right",
              cell: (r) => (r.weekdayAverage === null ? <span className="text-content-tertiary">–</span> : formatNumber(r.weekdayAverage)),
            },
          ]
        : [
            product,
            { key: "store", header: "Toko", cell: (r) => r.storeName },
            { key: "region", header: "Wilayah", cell: (r) => r.regionName },
            since,
            { key: "alert", header: "Alert email", cell: (r) => <AlertDeliveryPill alert={r.alert} now={now} /> },
            {
              key: "updated",
              header: "Stok diperbarui",
              cell: (r) => (r.stockUpdatedAt ? formatMoment(r.stockUpdatedAt, now) : "–"),
            },
          ]
  return (
    <DataTable<OutOfStockRow>
      rows={rows}
      rowKey={(r) => String(r.stockoutId)}
      columns={columns}
      minWidth={variant === "full" ? 760 : 380}
      empty={<EmptyState title="Tidak ada stok habis" description="Semua produk yang dijual masih ada stoknya." />}
    />
  )
}

/** Glossary: Expiring Soon. Batches expiring within 7 days, soonest first. */
export function ExpiringTable({ rows, showStore }: { rows: ExpiringBatchRow[]; showStore: boolean }) {
  return (
    <DataTable<ExpiringBatchRow>
      rows={rows}
      rowKey={(r) => `${r.storeId}|${r.productId}|${r.batchNo}`}
      minWidth={showStore ? 760 : 560}
      empty={<EmptyState title="Tidak ada batch yang segera kedaluwarsa" />}
      columns={[
        {
          key: "product",
          header: "Produk",
          rowHeader: true,
          cell: (r) => <strong className="font-semibold">{r.productName}</strong>,
        },
        ...(showStore
          ? [{ key: "store", header: "Toko", cell: (r: ExpiringBatchRow) => <CellTitle title={r.storeName} meta={r.regionName} /> }]
          : []),
        { key: "batch", header: "Batch", cell: (r) => r.batchNo },
        { key: "qty", header: "Jumlah", align: "right", cell: (r) => formatNumber(r.quantity) },
        { key: "expiry", header: "Kedaluwarsa", cell: (r) => formatBusinessDay(r.expiryDate) },
        {
          key: "left",
          header: "Sisa",
          cell: (r) => (
            <StatusPill tone={expiryTone(r.daysLeft)}>{r.daysLeft === 0 ? "Hari ini" : `${r.daysLeft} hari`}</StatusPill>
          ),
        },
      ]}
    />
  )
}
