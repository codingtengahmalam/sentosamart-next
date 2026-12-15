import type { ReactNode } from "react"

import { deltaDirection, formatDelta, formatPointsDelta } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * A coloured change: `▲ 3,1%` green, `▼ 24,0%` red, followed by muted context
 * such as "vs rata-rata Sabtu".
 */
export function DeltaText({
  change,
  unit = "percent",
  context,
  className,
}: {
  /** Relative change (0.031 = 3,1%) or, for points, the share difference (0.009 = 0,9 poin). */
  change: number
  unit?: "percent" | "points"
  context?: ReactNode
  className?: string
}) {
  const direction = deltaDirection(change)
  return (
    <span
      className={cn(
        "font-medium",
        direction === "up" && "text-positive",
        direction === "down" && "text-negative",
        direction === "flat" && "text-content-secondary",
        className,
      )}
    >
      <span className="tabular-nums">
        {unit === "points" ? formatPointsDelta(change) : formatDelta(change)}
      </span>
      {context && (
        <>
          {" "}
          <span className="font-normal text-content-tertiary">{context}</span>
        </>
      )}
    </span>
  )
}
