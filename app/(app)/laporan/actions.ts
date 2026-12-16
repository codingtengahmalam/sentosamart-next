"use server"

import { redirect } from "next/navigation"

import {
  createScheduledReport,
  deleteScheduledReport,
  updateScheduledReport,
  type ReportCadence,
} from "@/lib/monitoring/scheduled-reports"
import { appContext } from "@/lib/server/context"
import { formFailure, idField, reportScopeField, textField, type FormState } from "@/lib/server/forms"
import { requireRole } from "@/lib/server/session"

/** "Simpan jadwal": creates a Scheduled Report, or changes the one in `id`. BI Leads only. */
export async function saveScheduledReportAction(_previous: FormState, form: FormData): Promise<FormState> {
  const user = await requireRole("bi_lead")
  const scope = reportScopeField(form)
  if (!scope) return { error: "Pilih cakupan laporan.", field: "scope" }
  const input = {
    name: textField(form, "name"),
    cadence: textField(form, "cadence") as ReportCadence,
    scope,
    recipientIds: form.getAll("recipientIds").filter((v): v is string => typeof v === "string"),
  }
  const id = idField(form, "id")
  try {
    if (id) await updateScheduledReport(appContext(), user, id, input)
    else await createScheduledReport(appContext(), user, input)
  } catch (error) {
    return formFailure(error)
  }
  redirect("/laporan")
}

/** "Hapus jadwal" on "Ubah jadwal". Its delivery history stays. */
export async function deleteScheduledReportAction(form: FormData): Promise<void> {
  const user = await requireRole("bi_lead")
  const id = idField(form, "id")
  if (id) await deleteScheduledReport(appContext(), user, id)
  redirect("/laporan")
}
