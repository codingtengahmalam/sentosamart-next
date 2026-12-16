import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { DataTable } from "@/components/widgets/data-table"
import { Panel } from "@/components/widgets/panel"
import { EmptyState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatBusinessDay, formatDateShort, formatDayRange, formatTime } from "@/lib/format"
import { CADENCE_LABEL, type ReportDeliveryRow, type ScheduledReportRow } from "@/lib/monitoring/scheduled-reports"

/** "Laporan terjadwal" (board 06): name (opens "Ubah jadwal"), frequency, scope, recipients and the next due day. */
export function ScheduledReportsPanel({ rows }: { rows: ScheduledReportRow[] }) {
  return (
    <Panel
      title="Laporan terjadwal"
      aside={
        <Link href="/laporan/jadwal/baru" className={buttonVariants({ variant: "secondary" })}>
          + Jadwal baru
        </Link>
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada laporan terjadwal"
          description="Buat jadwal agar laporan harian, mingguan atau bulanan dikirim ke penerima lewat email."
        />
      ) : (
        <DataTable<ScheduledReportRow>
          rows={rows}
          rowKey={(r) => String(r.id)}
          minWidth={540}
          columns={[
            {
              key: "name",
              header: "Laporan",
              rowHeader: true,
              cell: (r) => (
                <Link href={`/laporan/jadwal/${r.id}`} className="font-semibold hover:underline" title="Ubah jadwal">
                  {r.name}
                </Link>
              ),
            },
            { key: "cadence", header: "Frekuensi", cell: (r) => CADENCE_LABEL[r.cadence] },
            { key: "scope", header: "Cakupan", cell: (r) => r.scopeLabel },
            {
              key: "recipients",
              header: "Penerima",
              cell: (r) => (
                <span title={r.recipients.map((x) => x.name).join(", ")}>
                  {r.recipients.length === 1 ? r.recipients[0].name : `${r.recipients.length} orang`}
                </span>
              ),
            },
            {
              key: "next",
              header: "Berikutnya",
              cell: (r) =>
                r.nextDue ? (
                  formatBusinessDay(r.nextDue).replace(/ \d{4}$/, "")
                ) : (
                  <span className="text-content-secondary" title="Tokonya sudah nonaktif, jadi laporan ini tidak dikirim lagi.">
                    Berhenti
                  </span>
                ),
            },
          ]}
        />
      )}
    </Panel>
  )
}

/** "Riwayat pengiriman": time, Report and period, Terkirim or Gagal with the reason. */
export function DeliveryHistoryPanel({ rows }: { rows: ReportDeliveryRow[] }) {
  return (
    <Panel title="Riwayat pengiriman">
      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada pengiriman"
          description="Pengiriman muncul setelah admin menjalankan laporan jatuh tempo di Kontrol demo."
        />
      ) : (
        <DataTable<ReportDeliveryRow>
          rows={rows}
          rowKey={(r) => String(r.id)}
          minWidth={560}
          columns={[
            {
              key: "time",
              header: "Waktu kirim",
              cell: (r) => `${formatDateShort(r.referenceTime).replace(/ \d{4}$/, "")}, ${formatTime(r.referenceTime)}`,
            },
            {
              key: "report",
              header: "Laporan",
              cell: (r) => (
                <span className="flex flex-col">
                  <span>{r.reportName}</span>
                  <span className="text-xs text-content-tertiary">
                    {formatDayRange(r.periodFrom, r.periodTo, { short: true })}
                  </span>
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              cell: (r) =>
                r.status === "sent" ? (
                  <StatusPill tone="positive">Terkirim</StatusPill>
                ) : r.status === "failed" ? (
                  <span className="flex flex-col items-start gap-1">
                    <StatusPill tone="negative">Gagal{r.attempts > 0 ? `, ${r.attempts}× dicoba` : ""}</StatusPill>
                    {r.failureReason && <span className="text-xs text-content-secondary">{r.failureReason}</span>}
                  </span>
                ) : (
                  <StatusPill tone="info">Sedang dikirim</StatusPill>
                ),
            },
          ]}
        />
      )}
    </Panel>
  )
}
