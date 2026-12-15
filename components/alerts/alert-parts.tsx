import { BellIcon } from "lucide-react"

import { Panel, PanelLink } from "@/components/widgets/panel"
import { EmptyState } from "@/components/widgets/states"
import { StatusPill, type PillTone } from "@/components/widgets/status-pill"
import { formatMoment, formatPercent } from "@/lib/format"
import type { AlertRow, AlertStatus } from "@/lib/monitoring/alert-history"
import type { AlertKind } from "@/lib/monitoring/alerts"
import { cn } from "@/lib/utils"

export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  stockout: "Stok habis",
  sales_drop: "Penjualan turun",
  late_store: "Data telat",
}

const KIND_TONE: Record<AlertKind, PillTone> = {
  stockout: "negative",
  sales_drop: "info",
  late_store: "warning",
}

export function AlertKindPill({ kind }: { kind: AlertKind }) {
  return <StatusPill tone={KIND_TONE[kind]}>{ALERT_KIND_LABEL[kind]}</StatusPill>
}

/** What happened, in one line: "Minyak goreng 2 L habis", "Penjualan −24,0% dari rata-rata Sabtu". */
export function alertHeadline(alert: AlertRow): string {
  switch (alert.kind) {
    case "stockout":
      return `${alert.productName ?? "Produk"} habis`
    case "sales_drop":
      return alert.salesDrop
        ? `Penjualan −${formatPercent(Math.abs(alert.salesDrop.change))} dari rata-rata ${alert.salesDrop.weekday}`
        : "Penjualan turun"
    case "late_store":
      return alert.lateSince
        ? `Tidak ada data baru sejak ${formatMoment(alert.lateSince, alert.raisedAt)}`
        : "Data toko belum pernah lengkap"
  }
}

/** "Aktif" in red, "Pulih" in green; Sales Drop Alerts have no status. */
export function AlertStatusText({ status }: { status: AlertStatus }) {
  if (status === null) return <span className="text-content-tertiary">–</span>
  return (
    <span className={cn("font-semibold", status === "active" ? "text-negative" : "text-positive")}>
      {status === "active" ? "Aktif" : "Pulih"}
    </span>
  )
}

/** "Yohana Simatupang, Dian" or why nobody received it. */
export function AlertRecipients({ alert }: { alert: AlertRow }) {
  if (alert.recipients.length === 0) {
    return (
      <span className="text-content-tertiary">
        {alert.kind === "late_store" ? "Belum ada BI lead" : "Wilayah belum punya regional manager"}
      </span>
    )
  }
  return (
    <span className="flex flex-col">
      {alert.recipients.map((r) => (
        <span key={r.email}>
          {r.name}
          {r.outcome === "failed" && <span className="text-negative"> (gagal terkirim)</span>}
        </span>
      ))}
    </span>
  )
}

/**
 * "Alert terbaru" (board 01) or "Alert ke email kamu" (board 13): the latest
 * three, with a link to the Alert page.
 */
export function RecentAlertsPanel({
  title,
  alerts,
  now,
  showRecipients,
  className,
}: {
  title: string
  alerts: AlertRow[]
  now: Date
  showRecipients: boolean
  className?: string
}) {
  return (
    <Panel className={className} title={title} aside={<PanelLink href="/alert">Semua alert</PanelLink>}>
      {alerts.length === 0 ? (
        <EmptyState icon={BellIcon} title="Belum ada alert" description="Alert muncul di sini begitu dikirim." />
      ) : (
        <ul className="flex flex-col divide-y divide-stroke">
          {alerts.map((alert) => (
            <li key={alert.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <AlertKindPill kind={alert.kind} />
                <span className="text-xs text-content-secondary">{formatMoment(alert.raisedAt, now)} WIB</span>
              </div>
              <p className="text-sm leading-5">
                {alertHeadline(alert)}, {alert.storeName}
              </p>
              {showRecipients && (
                <p className="text-xs text-content-secondary">
                  {alert.recipients.length === 0
                    ? "Tidak dikirim: belum ada penerima"
                    : `Email ke ${alert.recipients.map((r) => r.name).join(", ")}`}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
