import type { ReactNode } from "react"

import { ScheduleForm, type ScheduleValues } from "@/components/reports/schedule-form"
import { PageHeader } from "@/components/widgets/page-header"
import { businessDayOf } from "@/lib/business-day"
import { formatBusinessDay } from "@/lib/format"
import type { ActingUser } from "@/lib/monitoring/context"
import { nextDueDay, recipientCandidates } from "@/lib/monitoring/scheduled-reports"
import { listVisibleStores } from "@/lib/monitoring/scope"
import { appContext } from "@/lib/server/context"

import { saveScheduledReportAction } from "@/app/(app)/laporan/actions"

const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]
const dueLabel = (day: string) => `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${formatBusinessDay(day)}`

/** "Jadwal laporan baru" and "Ubah jadwal": the form with its options. */
export async function ScheduleFormPage({
  user,
  title,
  initial,
  actions,
}: {
  user: ActingUser
  title: string
  initial: ScheduleValues
  actions?: ReactNode
}) {
  const ctx = appContext()
  const today = businessDayOf(new Date())
  const stores = (await listVisibleStores(ctx, user, { statuses: ["connected", "not_connected"] })).map((s) => ({
    id: s.id,
    name: s.name,
    regionId: s.regionId,
    regionName: s.regionName,
  }))
  const regions = [...new Map(stores.map((s) => [s.regionId, { id: s.regionId, name: s.regionName }])).values()].sort(
    (a, b) => a.name.localeCompare(b.name),
  )
  return (
    <>
      <PageHeader back={{ label: "Laporan", href: "/laporan" }} title={title} actions={actions} />
      <ScheduleForm
        action={saveScheduledReportAction}
        initial={initial}
        regions={regions}
        stores={stores}
        candidates={await recipientCandidates(ctx, user)}
        nextDue={{
          daily: dueLabel(nextDueDay("daily", today)),
          weekly: dueLabel(nextDueDay("weekly", today)),
          monthly: dueLabel(nextDueDay("monthly", today)),
        }}
      />
    </>
  )
}
