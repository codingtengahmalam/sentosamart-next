import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { businessDayOf, toWibDateTimeInput } from "@/lib/business-day"
import { formatDateShort, formatTime } from "@/lib/format"
import { listPullStatus, type StorePullStatus } from "@/lib/monitoring/pulls"
import { listCarriedProducts } from "@/lib/monitoring/stock"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"
import { appSimulator } from "@/lib/server/simulator"

import { ControlPanel } from "./control-panel"
import { NotRespondingScenarioPanel } from "./not-responding-panel"
import { SalesDropScenarioPanel } from "./sales-drop-panel"
import { OutOfStockScenarioPanel } from "./scenario-panel"

export const metadata: Metadata = { title: "Kontrol demo · Sentosa Mart" }

function when(at: Date | null) {
  if (!at) return <span className="text-content-tertiary">Belum pernah</span>
  return `${formatDateShort(at)}, ${formatTime(at)}`
}

async function ControlContent() {
  const actor = await requireRole("admin")
  // Pulls, the late check and report runs always work (ADR 0005); the
  // scenarios need the simulated Store System (ADR 0002).
  const simulator = appSimulator()
  await connection()
  const now = new Date()
  const ctx = appContext()
  const [allStatus, carried] = await Promise.all([listPullStatus(ctx, actor), listCarriedProducts(ctx, actor)])
  const status = allStatus.filter((s) => s.storeStatus !== "deactivated")
  const products = new Map<string, string>(carried.map((c) => [c.productCode, c.productName]))
  const storeName = new Map(status.map((s) => [s.storeCode, s.storeName]))
  const silent = (simulator?.scenarios.notResponding() ?? []).map((code) => ({
    code,
    name: storeName.get(code) ?? code,
  }))
  const active = (simulator?.scenarios.outOfStock() ?? []).map((a) => ({
    ...a,
    storeName: storeName.get(a.storeCode) ?? a.storeCode,
    productName: products.get(a.productCode) ?? a.productCode,
  }))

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
      {simulator && (
        <>
          <OutOfStockScenarioPanel
            stores={status.map((s) => ({
              code: s.storeCode,
              name: s.storeName,
              products: carried
                .filter((c) => c.storeId === s.storeId)
                .map((c) => ({ code: c.productCode, name: c.productName })),
            }))}
            active={active}
          />
          <SalesDropScenarioPanel
            stores={status.map((s) => ({ code: s.storeCode, name: s.storeName }))}
            defaultDay={businessDayOf(now)}
            active={simulator.scenarios.salesDrops().map((d) => ({
              ...d,
              code: d.storeCode,
              name: storeName.get(d.storeCode) ?? d.storeCode,
            }))}
          />
          <NotRespondingScenarioPanel stores={status.map((s) => ({ code: s.storeCode, name: s.storeName }))} silent={silent} />
        </>
      )}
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
            { key: "stock", header: "Stok berhasil", cell: (s) => when(s.lastSuccess.stock) },
            { key: "members", header: "Member berhasil", cell: (s) => when(s.lastSuccess.members) },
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
