"use client"

import type { ReactNode } from "react"
import { Bar, BarChart, XAxis, YAxis } from "recharts"

import { ChartContainer, type ChartConfig } from "@/components/ui/chart"

export type GroupedBarPoint = {
  label: string
  /** Today's value (brand bar). */
  value: number
  /** Comparison value (grey bar), e.g. the 4-week weekday average. */
  comparison?: number
}

const config = {
  value: { label: "Hari ini", color: "var(--brand)" },
  comparison: { label: "Rata-rata", color: "var(--track)" },
} satisfies ChartConfig

/**
 * Side-by-side bars per group (Bandingkan wilayah). Put the per-group caption
 * (value and delta) below it with `GroupedBarCaptions`.
 */
export function GroupedBarChart({
  data,
  className,
}: {
  data: GroupedBarPoint[]
  className?: string
}) {
  return (
    <ChartContainer config={config} className={className ?? "aspect-auto h-[220px] w-full"}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 8 }} barGap={6}>
        <XAxis dataKey="label" hide />
        <YAxis hide domain={[0, "dataMax"]} />
        <Bar
          dataKey="value"
          fill="var(--brand)"
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
          isAnimationActive={false}
        />
        <Bar
          dataKey="comparison"
          fill="var(--track)"
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartContainer>
  )
}

/** Captions under each group: bold name, then a line such as "Rp1,94 M, ▲ 4,8%". */
export function GroupedBarCaptions({
  items,
}: {
  items: { label: string; detail: ReactNode; tone?: "negative" }[]
}) {
  return (
    <div
      className="grid gap-4 border-t border-stroke px-2 pt-3 text-center text-[13px] leading-[18px]"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5">
          <span className="font-semibold">{item.label}</span>
          <span className={item.tone === "negative" ? "text-negative" : "text-content-secondary"}>
            {item.detail}
          </span>
        </div>
      ))}
    </div>
  )
}
