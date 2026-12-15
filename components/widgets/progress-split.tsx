import type { ReactNode } from "react"

import { ShareBar } from "@/components/widgets/share-bar"
import { formatNumber } from "@/lib/format"

/**
 * On-time versus late progress (Kesegaran data): "139 / 142 toko",
 * a green/amber bar and a caption such as "Tarikan terakhir 23.45".
 */
export function ProgressSplit({
  label,
  onTime,
  total,
  unit = "toko",
  caption,
}: {
  label: ReactNode
  onTime: number
  total: number
  unit?: string
  caption?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums">
          <strong>{formatNumber(onTime)}</strong> / {formatNumber(total)} {unit}
        </span>
      </div>
      <ShareBar
        share={total > 0 ? onTime / total : 0}
        height={8}
        colors={["bg-positive-solid", "bg-warning-solid"]}
      />
      {caption && <span className="text-xs leading-4 text-content-tertiary">{caption}</span>}
    </div>
  )
}
