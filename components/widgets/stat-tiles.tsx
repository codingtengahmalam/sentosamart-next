import type { ReactNode } from "react"

/** Small grey tiles with a caption and a figure ("Baru 30 hari 7.912"). */
export function StatTiles({ items }: { items: { label: ReactNode; value: ReactNode }[] }) {
  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-0.5 rounded-lg bg-page px-3 py-2.5">
          <span className="text-xs leading-4 text-content-secondary">{item.label}</span>
          <span className="text-lg leading-6 font-bold tabular-nums">{item.value}</span>
        </div>
      ))}
    </div>
  )
}
