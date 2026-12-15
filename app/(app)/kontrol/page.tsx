import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { toWibDateTimeInput } from "@/lib/business-day"
import { readConfig } from "@/lib/config"
import { formatDateShort, formatTime } from "@/lib/format"
import { listPullStatus, type StorePullStatus } from "@/lib/monitoring/pulls"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

import { ControlPanel } from "./control-panel"

export const metadata: Metadata = { title: "Kontrol demo · Sentosa Mart" }

function when(at: Date | null) {
  if (!at) return <span className="text-content-tertiary">Belum pernah</span>
  return `${formatDateShort(at)}, ${formatTime(at)}`
}

async function ControlContent() {
  const actor = await requireRole("admin")
  if (!readConfig().simulatorEnabled) notFound()
  await connection()
  const now = new Date()
  const status = (await listPullStatus(appContext(), actor)).filter((s) => s.storeStatus !== "deactivated")

  return (
    <>
      <PageHeader
        title="Kontrol demo"
        description="Jalankan tarikan data untuk waktu acuan yang dipilih. Tidak ada yang berjalan otomatis."
      />
      <ControlPanel
        defaultReferenceTime={toWibDateTimeInput(now)}
        stores={status.map((s) => ({ id: s.storeId, code: s.storeCode, name: s.storeName }))}
      />
      <Panel title="Tarikan terakhir per toko">
        <DataTable<StorePullStatus>
          rows={status}
          rowKey={(s) => String(s.storeId)}
          minWidth={680}
          columns={[
            { key: "store", header: "Toko", rowHeader: true, cell: (s) => <CellTitle title={s.storeName} meta={s.storeCode} /> },
            { key: "region", header: "Wilayah", cell: (s) => s.regionName },
            {
              key: "status",
              header: "Status",
              cell: (s) =>
                s.storeStatus === "connected" ? (
                  <StatusPill tone="positive">Terhubung</StatusPill>
                ) : (
                  <StatusPill tone="info">Toko baru</StatusPill>
                ),
            },
            { key: "sales", header: "Penjualan berhasil", cell: (s) => when(s.lastSuccess.sales) },
            {
              key: "failure",
              header: "Tarikan terakhir gagal",
              cell: (s) =>
                s.lastFailure ? (
                  <span className="text-negative">
                    {when(s.lastFailure.referenceTime)} · {s.lastFailure.error}
                  </span>
                ) : (
                  <span className="text-content-tertiary">–</span>
                ),
            },
          ]}
        />
      </Panel>
    </>
  )
}

export default function KontrolPage() {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <ControlContent />
    </Suspense>
  )
}
