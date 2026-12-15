import type { ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export type PillTone = "positive" | "warning" | "negative" | "info" | "neutral" | "brand"

/**
 * Status pill. Colours follow docs/design/README.md:
 * red Stok habis / Aktif / Gagal / 2–3 hari; amber Data telat / Telat sejak … /
 * Belum lengkap / 5–7 hari; blue Penjualan turun / Toko baru;
 * green Lengkap / Tepat waktu / Terkirim / Pulih.
 */
export function StatusPill({
  tone,
  children,
  className,
  title,
}: {
  tone: PillTone
  children: ReactNode
  className?: string
  /** Tooltip with the reason, e.g. why an Alert reached nobody. */
  title?: string
}) {
  return (
    <Badge variant={tone} title={title} className={cn("h-auto px-2.5 py-0.5 leading-4", className)}>
      {children}
    </Badge>
  )
}

/** Pill tone for a Batch's days left until expiry (Expiring Soon). */
export function expiryTone(daysLeft: number): PillTone {
  return daysLeft <= 3 ? "negative" : "warning"
}
