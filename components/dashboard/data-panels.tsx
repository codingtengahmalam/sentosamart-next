import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { DeltaText } from "@/components/widgets/delta-text"
import { Panel, PanelLink } from "@/components/widgets/panel"
import { ProgressSplit } from "@/components/widgets/progress-split"
import { EmptyState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatMoment, formatNumber, formatRupiah } from "@/lib/format"
import type { DataFreshness, OpenLatePeriod } from "@/lib/monitoring/late"
import type { StoreSalesRow } from "@/lib/monitoring/sales"

const KIND_LABEL = { sales: "Penjualan", stock: "Stok", members: "Member" } as const

/** "Telat sejak 21.04" / "Lengkap" / "Toko baru" for one Store. */
export function DataPill({ status, late, now }: { status: StoreSalesRow["status"]; late?: OpenLatePeriod; now: Date }) {
  if (status === "not_connected") return <StatusPill tone="info">Toko baru</StatusPill>
  if (late) {
    const since = late.lastSuccessAt ?? late.startedAt
    return <StatusPill tone="warning">Telat sejak {formatMoment(since, now)}</StatusPill>
  }
  return <StatusPill tone="positive">Lengkap</StatusPill>
}

/** "Belum lengkap" next to a total that includes Late Stores (board 16). */
export function IncompletePill() {
  return <StatusPill tone="warning">Belum lengkap</StatusPill>
}

type AttentionRow = StoreSalesRow & { outOfStock: number; late?: OpenLatePeriod }

/**
 * Ringkasan's "Toko yang perlu perhatian" (board 01): Stores that are Late,
 * have products Out of Stock or sell below their comparison, worst first.
 */
export function AttentionStoresPanel({
  stores,
  outOfStock,
  late,
  now,
  periodTitle,
  comparisonHeader,
  className,
}: {
  stores: StoreSalesRow[]
  outOfStock: Map<number, number>
  late: Map<number, OpenLatePeriod>
  now: Date
  periodTitle: string
  comparisonHeader: string
  className?: string
}) {
  const score = (r: AttentionRow) =>
    (r.late ? 15 : 0) + r.outOfStock * 3 + (r.change !== null && r.change < 0 ? -r.change * 100 : 0)
  const rows: AttentionRow[] = stores
    .filter((s) => s.status === "connected")
    .map((s) => ({ ...s, outOfStock: outOfStock.get(s.id) ?? 0, late: late.get(s.id) }))
    .filter((r) => r.late || r.outOfStock > 0 || (r.change !== null && r.change < 0))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 5)
  return (
    <Panel className={className} title="Toko yang perlu perhatian">
      <DataTable<AttentionRow>
        rows={rows}
        rowKey={(r) => String(r.id)}
        minWidth={620}
        empty={<EmptyState title="Semua toko aman" description="Tidak ada toko yang telat, kehabisan stok atau turun penjualannya." />}
        columns={[
          { key: "store", header: "Toko", rowHeader: true, cell: (r) => <CellTitle title={r.name} meta={r.regionName} /> },
          { key: "sales", header: `Penjualan ${periodTitle}`, align: "right", cell: (r) => formatRupiah(r.netSales) },
          {
            key: "change",
            header: comparisonHeader,
            align: "right",
            cell: (r) =>
              r.late ? (
                <span className="text-content-secondary">belum lengkap</span>
              ) : r.change === null ? (
                <span className="text-content-tertiary">–</span>
              ) : (
                <DeltaText change={r.change} />
              ),
          },
          {
            key: "out",
            header: "Stok habis",
            align: "right",
            cell: (r) => <span className={r.outOfStock > 0 ? "font-semibold text-negative" : undefined}>{formatNumber(r.outOfStock)}</span>,
          },
          { key: "data", header: "Data", cell: (r) => <DataPill status={r.status} late={r.late} now={now} /> },
        ]}
      />
    </Panel>
  )
}

/** Ringkasan's "Kesegaran data" (board 01): Stores with fresh sales, stock and Member data. */
export function FreshnessPanel({
  freshness,
  now,
  detailHref,
  className,
}: {
  freshness: DataFreshness
  now: Date
  detailHref?: string
  className?: string
}) {
  return (
    <Panel
      className={className}
      title="Kesegaran data"
      aside={detailHref && <PanelLink href={detailHref}>Detail</PanelLink>}
    >
      {freshness.connected === 0 ? (
        <EmptyState title="Belum ada toko terhubung" />
      ) : (
        <div className="flex flex-col gap-4">
          {freshness.kinds.map((k) => (
            <ProgressSplit
              key={k.kind}
              label={KIND_LABEL[k.kind]}
              onTime={k.fresh}
              total={freshness.connected}
              caption={k.latest ? `Tarikan terakhir ${formatMoment(k.latest, now)} WIB` : "Belum pernah ditarik"}
            />
          ))}
          <p className="text-xs text-content-tertiary">Segar = tarikan berhasil dalam 2 jam terakhir.</p>
        </div>
      )}
    </Panel>
  )
}
