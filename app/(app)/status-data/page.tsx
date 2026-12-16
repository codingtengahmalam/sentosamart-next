import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { QuerySelect } from "@/components/widgets/query-select"
import { ExportButton } from "@/components/widgets/export-button"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatDuration, formatMoment, formatNumber } from "@/lib/format"
import { listDataStatus, type DataStatus, type StoreDataStatus } from "@/lib/monitoring/late"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Status data toko · Sentosa Mart" }

const FILTERS = [
  { value: "semua", label: "Semua status" },
  { value: "telat", label: "Telat" },
  { value: "baru", label: "Toko baru" },
  { value: "tepat", label: "Tepat waktu" },
] as const
const FILTER_STATUS: Record<string, DataStatus> = { telat: "late", baru: "new", tepat: "on_time" }

function lastPull(at: Date | null, now: Date) {
  return at ? formatMoment(at, now) : <span className="text-content-tertiary">belum ada</span>
}

function StatusCell({ row, now }: { row: StoreDataStatus; now: Date }) {
  if (row.status === "new") {
    return <StatusPill tone="info">Toko baru, ditambahkan {formatMoment(row.createdAt, now)}</StatusPill>
  }
  if (row.status === "late" && row.late) {
    const since = row.late.lastSuccessAt
    return (
      <StatusPill tone="warning" title={`Periode telat sejak ${formatMoment(row.late.startedAt, now)} WIB`}>
        {since
          ? `Telat ${formatDuration(Math.max(now.getTime(), row.late.startedAt.getTime()) - since.getTime())}`
          : "Telat, data belum lengkap"}
      </StatusPill>
    )
  }
  return <StatusPill tone="positive">Tepat waktu</StatusPill>
}

async function StatusContent({ searchParams }: { searchParams: PageProps<"/status-data">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst")
  const params = await searchParams
  await connection()
  const now = new Date()
  const rows = await listDataStatus(appContext(), user)
  const filter = typeof params.status === "string" && params.status in FILTER_STATUS ? params.status : "semua"
  const shown = filter === "semua" ? rows : rows.filter((r) => r.status === FILTER_STATUS[filter])
  const count = (status: DataStatus) => rows.filter((r) => r.status === status).length
  const connected = rows.filter((r) => r.storeStatus === "connected").length
  const newStores = count("new")

  return (
    <>
      <PageHeader
        title="Status data toko"
        description="Telat = tarikan berhasil tertua (penjualan, stok, member) lebih dari 2 jam saat cek toko telat"
        actions={
          <QuerySelect label="Status" param="status" value={filter} options={[...FILTERS]} triggerClassName="w-44" />
        }
      />
      <KpiGrid min={220}>
        <KpiCard
          label="Toko terhubung"
          value={`${formatNumber(connected)} / ${formatNumber(rows.length)}`}
          caption={
            <span className="text-content-secondary">
              {newStores > 0 ? `${formatNumber(newStores)} toko baru belum ditarik` : "Semua toko aktif sudah terhubung"}
            </span>
          }
        />
        <KpiCard
          label="Tepat waktu"
          value={formatNumber(count("on_time"))}
          tone="positive"
          caption={<span className="text-content-secondary">data berumur 2 jam atau kurang</span>}
        />
        <KpiCard
          label="Telat lebih dari 2 jam"
          value={formatNumber(count("late"))}
          tone={count("late") > 0 ? "warning" : undefined}
          caption={
            <span className="text-content-secondary">
              {count("late") > 0 ? "alert sudah dikirim ke BI lead" : "tidak ada periode telat terbuka"}
            </span>
          }
        />
      </KpiGrid>
      <Panel
        title="Tarikan terakhir per toko"
        aside={
          <ExportButton
            table="status-data"
            title="Ekspor status data toko"
            scope={`Semua lokasi${filter === "semua" ? "" : ` · ${FILTERS.find((f) => f.value === filter)?.label.toLowerCase()}`}`}
            params={{ status: filter === "semua" ? undefined : filter }}
          />
        }
      >
        <DataTable<StoreDataStatus>
          rows={shown}
          rowKey={(r) => String(r.storeId)}
          minWidth={820}
          empty={<EmptyState title="Tidak ada toko dengan status ini" />}
          columns={[
            { key: "store", header: "Toko", rowHeader: true, cell: (r) => <CellTitle title={r.storeName} meta={r.storeCode} /> },
            { key: "region", header: "Wilayah", cell: (r) => r.regionName },
            { key: "sales", header: "Penjualan", cell: (r) => lastPull(r.lastSuccess.sales, now) },
            { key: "stock", header: "Stok", cell: (r) => lastPull(r.lastSuccess.stock, now) },
            { key: "members", header: "Member", cell: (r) => lastPull(r.lastSuccess.members, now) },
            { key: "status", header: "Status", cell: (r) => <StatusCell row={r} now={now} /> },
          ]}
        />
      </Panel>
    </>
  )
}

export default function StatusDataPage(props: PageProps<"/status-data">) {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <StatusContent searchParams={props.searchParams} />
    </Suspense>
  )
}
