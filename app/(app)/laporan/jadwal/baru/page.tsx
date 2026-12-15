import type { Metadata } from "next"
import { Suspense } from "react"

import { ScheduleFormPage } from "@/components/reports/schedule-form-page"
import { LoadingState } from "@/components/widgets/states"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Jadwal laporan baru · Sentosa Mart" }

async function NewSchedule() {
  const user = await requireRole("bi_lead")
  return (
    <ScheduleFormPage
      user={user}
      title="Jadwal laporan baru"
      initial={{ name: "", cadence: "daily", cakupan: "semua", recipientIds: [user.id] }}
    />
  )
}

export default function NewSchedulePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <NewSchedule />
    </Suspense>
  )
}
