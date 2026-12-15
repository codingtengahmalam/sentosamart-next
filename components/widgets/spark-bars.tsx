import { cn } from "@/lib/utils"

export type SparkPoint = { label: string; value: number }

/**
 * The 7-day mini bar chart under a KPI. Past days are faded brand bars;
 * the last bar (today, still running) is hatched.
 */
export function SparkBars({
  points,
  formatValue = String,
  className,
}: {
  points: SparkPoint[]
  formatValue?: (value: number) => string
  className?: string
}) {
  const max = Math.max(...points.map((p) => p.value), 0) || 1
  return (
    <div aria-hidden className={cn("flex h-8 items-end gap-0.5", className)}>
      {points.map((point, i) => {
        const current = i === points.length - 1
        return (
          <div
            key={`${point.label}-${i}`}
            title={`${point.label}: ${formatValue(point.value)}`}
            className={cn(
              "flex-1 rounded-t-[2px]",
              current ? "bg-hatch" : "bg-brand opacity-35",
            )}
            style={{ height: `${(point.value / max) * 100}%` }}
          />
        )
      })}
    </div>
  )
}
