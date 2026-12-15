import {
  CircleAlertIcon,
  DatabaseIcon,
  type LucideIcon,
  SearchIcon,
} from "lucide-react"
import type { ReactNode } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** Centred icon disc, title and hint. Base for the empty, no-result and error states. */
export function EmptyState({
  icon: Icon = DatabaseIcon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1.5 px-4 py-10 text-center",
        className,
      )}
    >
      <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-surface-muted">
        <Icon aria-hidden className="size-[18px] text-content-secondary" />
      </div>
      <p className="font-semibold">{title}</p>
      {description && (
        <p className="text-xs leading-4 text-content-secondary">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/** "Tidak ada yang cocok dengan …" for a search with no rows. */
export function NoResultsState({
  query,
  hint = "Cari pakai nama lain atau nomor HP",
}: {
  query: string
  hint?: ReactNode
}) {
  return (
    <EmptyState
      icon={SearchIcon}
      title={`Tidak ada yang cocok dengan "${query}"`}
      description={hint}
    />
  )
}

/** "Data … gagal dimuat" with a retry control (pass a button or a link as `retry`). */
export function ErrorState({
  title,
  description = "Server tidak merespons",
  retry,
}: {
  title: ReactNode
  description?: ReactNode
  retry?: ReactNode
}) {
  return (
    <EmptyState
      icon={CircleAlertIcon}
      title={title}
      description={description}
      action={retry}
    />
  )
}

/** Skeleton for a dashboard block: KPI cards over a bar chart. */
export function LoadingState({
  cards = 3,
  bars = 12,
  label = "Memuat data",
}: {
  cards?: number
  bars?: number
  label?: string
}) {
  // Fixed heights keep the skeleton stable between renders.
  const heights = [32, 48, 64, 56, 76, 96, 72, 54, 64, 84, 100, 76]
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4">
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${cards}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-lg border border-stroke p-4">
            <Skeleton className="h-3 w-2/3 rounded-sm bg-surface-muted" />
            <Skeleton className="h-6 w-2/5 rounded-sm bg-surface-muted" />
            <Skeleton className="h-2.5 w-3/4 rounded-sm bg-surface-muted" />
          </div>
        ))}
      </div>
      <Skeleton className="h-3.5 w-40 rounded-sm bg-surface-muted" />
      <div className="flex h-28 items-end gap-2">
        {Array.from({ length: bars }, (_, i) => (
          <Skeleton
            key={i}
            className="flex-1 rounded-sm bg-surface-muted"
            style={{ height: `${heights[i % heights.length]}%` }}
          />
        ))}
      </div>
    </div>
  )
}
