import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { DeleteScheduleButton } from "@/components/reports/delete-schedule-button"
import { ScheduleFormPage } from "@/components/reports/schedule-form-page"
import { LoadingState } from "@/components/widgets/states"
import { getScheduledReport } from "@/lib/monitoring/scheduled-reports"
import { appContext } from "@/lib/server/context"
import { orNotFound } from "@/lib/server/location-params"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Ubah jadwal laporan · Sentosa Mart" }

async function EditSchedule({ params }: { params: PageProps<"/laporan/jadwal/[id]">["params"] }) {
  const user = await requireRole("bi_lead")
  await connection()
  const report = await orNotFound(getScheduledReport(appContext(), user, Number((await params).id), new Date()))
  const scope = report.scope
  return (
    <ScheduleFormPage
      user={user}
      title="Ubah jadwal laporan"
      actions={<DeleteScheduleButton id={report.id} name={report.name} />}
      initial={{
        id: report.id,
        name: report.name,
        cadence: report.cadence,
        cakupan: scope.kind === "all" ? "semua" : scope.kind === "region" ? "wilayah" : "toko",
        wilayah: scope.kind === "region" ? String(scope.regionId) : undefined,
        toko: scope.kind === "store" ? String(scope.storeId) : undefined,
        recipientIds: report.recipients.map((r) => r.id),
      }}
    />
  )
}

export default function EditSchedulePage(props: PageProps<"/laporan/jadwal/[id]">) {
  return (
    <Suspense fallback={<LoadingState />}>
      <EditSchedule params={props.params} />
    </Suspense>
  )
}
