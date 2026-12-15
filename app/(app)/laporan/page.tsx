import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { ReportBuilder, type ReportScopeChoice } from "@/components/reports/report-builder"
import { DeliveryHistoryPanel, ScheduledReportsPanel } from "@/components/reports/schedule-panels"
import { PageHeader } from "@/components/widgets/page-header"
import { LoadingState } from "@/components/widgets/states"
import { businessDayOf } from "@/lib/business-day"
import { firstSalesDay } from "@/lib/monitoring/sales"
import { listReportDeliveries, listScheduledReports } from "@/lib/monitoring/scheduled-reports"
import { listVisibleStores } from "@/lib/monitoring/scope"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Laporan · Sentosa Mart" }

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined)
const isDay = (value: string | undefined) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined)

async function LaporanContent({ searchParams }: { searchParams: PageProps<"/laporan">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  await connection()
  const params = await searchParams
  const ctx = appContext()
  const today = businessDayOf(new Date())
  // Deactivated Stores stay pickable: their history stays in Reports.
  const stores = await listVisibleStores(ctx, user)
  const regions = [...new Map(stores.map((s) => [s.regionId, { id: s.regionId, name: s.regionName }])).values()]
  const scopes: ReportScopeChoice[] =
    user.scope.kind === "all" ? ["semua", "wilayah", "toko"] : user.scope.kind === "region" ? ["wilayah", "toko"] : ["toko"]
  const asked = one(params.cakupan)

  return (
    <>
      <PageHeader title="Laporan" />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <ReportBuilder
          scopes={scopes}
          regions={regions.sort((a, b) => a.name.localeCompare(b.name))}
          stores={stores.map((s) => ({
            id: s.id,
            name: s.status === "deactivated" ? `${s.name} (nonaktif)` : s.name,
            regionName: s.regionName,
          }))}
          initial={{
            cakupan: asked === "semua" || asked === "wilayah" || asked === "toko" ? asked : scopes[0],
            wilayah: one(params.wilayah),
            toko: one(params.toko),
            dari: isDay(one(params.dari)) ?? `${today.slice(0, 8)}01`,
            sampai: isDay(one(params.sampai)) ?? today,
          }}
          min={(await firstSalesDay(ctx, user)) ?? undefined}
          max={today}
        />
        {user.role === "bi_lead" && (
          <div className="flex min-w-0 flex-col gap-4">
            <ScheduledReportsPanel rows={await listScheduledReports(ctx, user, new Date())} />
            <DeliveryHistoryPanel rows={await listReportDeliveries(ctx, user, { limit: 50 })} />
          </div>
        )}
      </div>
    </>
  )
}

export default function LaporanPage(props: PageProps<"/laporan">) {
  return (
    <Suspense fallback={<LoadingState />}>
      <LaporanContent searchParams={props.searchParams} />
    </Suspense>
  )
}
