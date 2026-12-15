import type { ReactNode } from "react"

import { TONE_TEXT, type Tone } from "@/components/widgets/tone"
import { cn } from "@/lib/utils"

/**
 * A KPI card. Three shapes from the boards:
 * - basic: label, value and a caption (or a DeltaText) — Penjualan, Stok, Member card;
 * - with `spark`: a 7-day SparkBars under the caption — Ringkasan;
 * - with `rows`: key-value rows under the headline figure — Store Manager Ringkasan.
 */
export function KpiCard({
  label,
  value,
  tone,
  caption,
  spark,
  rows,
  size = "lg",
  className,
}: {
  label: ReactNode
  value: ReactNode
  /** Colours the value, e.g. red for "Produk habis sekarang". */
  tone?: Tone | "brand"
  caption?: ReactNode
  spark?: ReactNode
  rows?: { label: ReactNode; value: ReactNode }[]
  /** `md` (24px value) for dense rows of five; `lg` (30px) otherwise. */
  size?: "md" | "lg"
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-lg border border-stroke bg-surface",
        size === "md" ? "gap-1.5 p-4" : "gap-2 p-[18px]",
        className,
      )}
    >
      <span
        className={cn(
          "text-[13px] leading-[18px] text-content-secondary",
          size === "md" && "font-medium",
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "font-bold tracking-[-0.01em] tabular-nums",
          size === "md" ? "text-2xl leading-8" : "text-3xl leading-9",
          tone === "brand" ? "text-brand" : tone ? TONE_TEXT[tone] : "text-content",
        )}
      >
        {value}
      </span>
      {caption && (
        <span
          className={cn(
            "text-content-secondary",
            size === "md" ? "text-xs leading-4" : "text-[13px] leading-[18px]",
          )}
        >
          {caption}
        </span>
      )}
      {spark}
      {rows && rows.length > 0 && (
        <dl className="mt-2 flex flex-col">
          {rows.map((row, i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 border-t border-stroke py-3 last:pb-0"
            >
              <dt className="text-content-secondary">{row.label}</dt>
              <dd className="font-semibold tabular-nums">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Responsive KPI row. */
export function KpiGrid({
  children,
  min = 200,
  className,
}: {
  children: ReactNode
  /** Minimum card width in px before wrapping. */
  min?: number
  className?: string
}) {
  return (
    <div
      className={cn("grid gap-3", className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))` }}
    >
      {children}
    </div>
  )
}
