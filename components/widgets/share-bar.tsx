import type { ReactNode } from "react"

import { formatPercent } from "@/lib/format"
import { cn } from "@/lib/utils"

export type ShareRow = {
  label: ReactNode
  /** Share of the first part, 0–1 (e.g. Member Share). */
  share: number
  /** Bold row, e.g. the national total. */
  emphasis?: boolean
}

/**
 * Stacked two-part bars (Member vs non-member): brand for the share,
 * grey for the rest, the percentage on the right.
 */
export function ShareBars({
  rows,
  partLabel = "member",
  restLabel = "non-member",
  labelWidth = 150,
}: {
  rows: ShareRow[]
  partLabel?: string
  restLabel?: string
  labelWidth?: number
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((row, i) => (
        <div
          key={i}
          title={`${typeof row.label === "string" ? row.label : ""}: ${partLabel} ${formatPercent(row.share)}, ${restLabel} ${formatPercent(1 - row.share)}`}
          className={cn("grid items-center gap-3", row.emphasis && "font-bold")}
          style={{ gridTemplateColumns: `${labelWidth}px minmax(0, 1fr) 52px` }}
        >
          <span>{row.label}</span>
          <ShareBar share={row.share} />
          <span className="text-right tabular-nums">{formatPercent(row.share)}</span>
        </div>
      ))}
    </div>
  )
}

/** A single stacked bar. */
export function ShareBar({
  share,
  height = 12,
  colors = ["bg-brand", "bg-track"],
}: {
  share: number
  height?: number
  colors?: [string, string]
}) {
  const clamped = Math.max(0, Math.min(1, share))
  return (
    <div className="flex gap-0.5" style={{ height }}>
      {clamped > 0 && (
        <div
          className={cn("rounded-l-[4px]", clamped === 1 && "rounded-r-[4px]", colors[0])}
          style={{ width: `${clamped * 100}%` }}
        />
      )}
      {clamped < 1 && (
        <div
          className={cn("flex-1 rounded-r-[4px]", clamped === 0 && "rounded-l-[4px]", colors[1])}
        />
      )}
    </div>
  )
}
