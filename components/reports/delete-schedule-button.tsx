"use client"

import { useTransition } from "react"

import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/widgets/confirm-dialog"

import { deleteScheduledReportAction } from "@/app/(app)/laporan/actions"

/** "Hapus jadwal" with a confirmation, then back to Laporan; the delivery history stays. */
export function DeleteScheduleButton({ id, name }: { id: number; name: string }) {
  const [pending, start] = useTransition()
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" disabled={pending} className="text-negative">
          {pending ? "Menghapus…" : "Hapus jadwal"}
        </Button>
      }
      title={`Hapus jadwal "${name}"?`}
      description="Laporan ini tidak dikirim lagi. Riwayat pengirimannya tetap ada."
      confirmLabel="Hapus jadwal"
      destructive
      onConfirm={() =>
        start(async () => {
          const form = new FormData()
          form.set("id", String(id))
          await deleteScheduledReportAction(form)
        })
      }
    />
  )
}
