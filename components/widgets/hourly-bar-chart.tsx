"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis, type BarShapeProps } from "recharts"

import { ChartContainer, type ChartConfig } from "@/components/ui/chart"
import { formatNumber, formatRupiahShort } from "@/lib/format"

export type HourlyPoint = {
  /** Hour of the WIB day, 0–23. */
  hour: number
  /** Net Sales in that hour. */
  value: number
  /** Average for the same hour on the comparison days; omit for no marker. */
  average?: number
}

const config = { value: { label: "Hari ini", color: "var(--brand)" } } satisfies ChartConfig

/** 0, 200 jt, 400 jt: whole units without "Rp", as on the axis in the design. */
function axisLabel(value: number) {
  if (value === 0) return "0"
  if (value >= 1e9) return `${formatNumber(value / 1e9, value % 1e9 ? 1 : 0)} M`
  if (value >= 1e6) return `${formatNumber(Math.round(value / 1e6))} jt`
  return formatNumber(value)
}

/** A round axis maximum with 2 steps, e.g. 431 jt -> 500 jt. */
function niceMax(max: number): number {
  if (max <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(max))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s * 2 >= max)
  return (step ?? 10 * magnitude) * 2
}

/**
 * Net Sales per hour: brand bars, a dashed average marker on each hour,
 * and the current (still running) hour hatched.
 */
export function HourlyBarChart({
  data,
  currentHour,
  averageLabel = "rata-rata",
  className,
}: {
  data: HourlyPoint[]
  currentHour?: number
  averageLabel?: string
  className?: string
}) {
  const top = niceMax(Math.max(...data.flatMap((d) => [d.value, d.average ?? 0])))
  const label = (hour: number) => String(hour).padStart(2, "0")

  const shape = (props: BarShapeProps) => {
    const { x, y, width, height, payload, background } = props
    const point = payload as HourlyPoint
    const barWidth = Math.min(width, 22)
    const barX = x + (width - barWidth) / 2
    const current = point.hour === currentHour
    const plot = background ?? { y: 0, height: 0 }
    const avgY =
      point.average === undefined
        ? undefined
        : (plot.y ?? 0) + (plot.height ?? 0) * (1 - point.average / top)
    const r = Math.min(4, height)
    return (
      <g>
        <title>
          {`${label(point.hour)}.00: ${formatRupiahShort(point.value)}${
            point.average === undefined
              ? ""
              : `, ${averageLabel} ${formatRupiahShort(point.average)}`
          }`}
        </title>
        {height > 0 && (
          <path
            d={`M${barX},${y + height} V${y + r} Q${barX},${y} ${barX + r},${y} H${barX + barWidth - r} Q${barX + barWidth},${y} ${barX + barWidth},${y + r} V${y + height} Z`}
            fill={current ? "url(#hatch-current-hour)" : "var(--brand)"}
          />
        )}
        {avgY !== undefined && (
          <line
            x1={x + width * 0.08}
            x2={x + width * 0.92}
            y1={avgY}
            y2={avgY}
            stroke="var(--content-secondary)"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}
      </g>
    )
  }

  return (
    <ChartContainer config={config} className={className ?? "aspect-auto h-[240px] w-full"}>
      <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap={4}>
        <defs>
          <pattern
            id="hatch-current-hour"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--brand-subtle)" />
            <rect width="3" height="6" fill="var(--brand)" />
          </pattern>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--stroke)" />
        <XAxis
          dataKey="hour"
          tickFormatter={label}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          fontSize={11}
        />
        <YAxis
          domain={[0, top]}
          ticks={[0, top / 2, top]}
          tickFormatter={axisLabel}
          tickLine={false}
          axisLine={false}
          width={48}
          fontSize={11}
        />
        <Bar dataKey="value" shape={shape} background={{ fill: "transparent" }} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  )
}
