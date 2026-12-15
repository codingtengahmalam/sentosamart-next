import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export type LegendSwatch = "brand" | "hatch" | "average" | "track" | "positive" | "warning"

const SWATCH: Record<LegendSwatch, string> = {
  brand: "size-2.5 rounded-[2px] bg-brand",
  hatch: "size-2.5 rounded-[2px] bg-hatch",
  track: "size-2.5 rounded-[2px] bg-track",
  positive: "size-2.5 rounded-[2px] bg-positive-solid",
  warning: "size-2.5 rounded-[2px] bg-warning-solid",
  average: "h-0 w-3 border-t-2 border-dashed border-content-secondary",
}

/** The small legend in a panel header: "■ Hari ini  ▨ Jam berjalan  ┄ Rata-rata Sabtu". */
export function ChartLegend({
  items,
  className,
}: {
  items: { swatch: LegendSwatch; label: ReactNode }[]
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap gap-3.5 text-xs leading-4 text-content-secondary",
        className,
      )}
    >
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1.5">
          <span aria-hidden className={SWATCH[item.swatch]} />
          {item.label}
        </span>
      ))}
    </div>
  )
}
