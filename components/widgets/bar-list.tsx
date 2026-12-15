import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export type BarListItem = {
  label: ReactNode
  /** Second line under the label, e.g. "48 toko · Rp40,4 jt per toko". */
  meta?: ReactNode
  value: number
  /** Optional comparison drawn as a dashed marker on the track. */
  marker?: number
  /** Right column, e.g. "Rp1,94 M ▲ 4,8%". */
  display: ReactNode
  /** Tooltip text. */
  title?: string
}

/**
 * Horizontal bar list (Penjualan per kategori / wilayah / toko, Produk terlaris):
 * label, a brand bar on a grey track, and a right-aligned figure.
 */
export function BarList({
  items,
  max,
  labelWidth = 118,
  valueWidth = 52,
  className,
}: {
  items: BarListItem[]
  /** Value of a full bar; defaults to the largest value or marker. */
  max?: number
  labelWidth?: number
  valueWidth?: number
  className?: string
}) {
  const full = max ?? Math.max(...items.flatMap((i) => [i.value, i.marker ?? 0]), 0)
  const pct = (v: number) => `${full > 0 ? Math.min(100, (v / full) * 100) : 0}%`
  const hasMeta = items.some((i) => i.meta)
  return (
    <div className={cn("flex flex-col", hasMeta ? "gap-[18px]" : "gap-3", className)}>
      {items.map((item, i) => (
        <div
          key={i}
          title={item.title}
          className="grid items-center gap-3"
          style={{
            gridTemplateColumns: `${labelWidth}px minmax(0, 1fr) ${valueWidth}px`,
          }}
        >
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{item.label}</span>
            {item.meta && (
              <span className="text-xs leading-4 text-content-tertiary">{item.meta}</span>
            )}
          </span>
          <div className="relative h-3 rounded-full bg-surface-muted">
            <div
              className="h-3 rounded-r-[4px] bg-brand"
              style={{ width: pct(item.value) }}
            />
            {item.marker !== undefined && (
              <div
                aria-hidden
                className="absolute -top-[3px] -bottom-[3px] border-l-2 border-dashed border-content-secondary"
                style={{ left: pct(item.marker) }}
              />
            )}
          </div>
          <span className="text-right whitespace-nowrap tabular-nums">{item.display}</span>
        </div>
      ))}
    </div>
  )
}
