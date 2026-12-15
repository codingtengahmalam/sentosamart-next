import Link from "next/link"
import type { ReactNode } from "react"

import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

export type Column<Row> = {
  key: string
  header: ReactNode
  cell: (row: Row) => ReactNode
  /** Numbers are right-aligned with tabular figures. */
  align?: "left" | "right"
  /** CSS width, e.g. "30%". */
  width?: string
  /** Bold row header cell with an optional muted second line. */
  rowHeader?: boolean
}

/**
 * The design's table: grey header row, 13px body, row dividers.
 * Rows link somewhere when `rowHref` is given (the whole row is clickable).
 * Server-renderable: no client JavaScript.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  rowHref,
  rowLabel,
  selectedKey,
  count,
  actions,
  empty,
  minWidth = 600,
  framed = true,
}: {
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  rowHref?: (row: Row) => string | undefined
  /** Accessible name of the row link, e.g. the Store name. */
  rowLabel?: (row: Row) => string
  /** Highlights one row (brand-subtle), e.g. the user being edited. */
  selectedKey?: string
  /** "5 dari 27 produk" under the table. */
  count?: { shown?: number; total: number; noun: string }
  /** Slot above the table on the right, e.g. an export button. */
  actions?: ReactNode
  /** Shown instead of the table body when there are no rows. */
  empty?: ReactNode
  minWidth?: number
  /** Bordered, rounded wrapper (as inside panels). */
  framed?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {actions && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
      {rows.length === 0 && empty ? (
        empty
      ) : (
        <div
          className={cn(
            "overflow-x-auto bg-surface",
            framed && "rounded-lg border border-stroke",
          )}
        >
          <table
            className="w-full border-separate border-spacing-0 text-[13px] leading-[18px]"
            style={{ minWidth }}
          >
            <thead>
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    style={{ width: col.width }}
                    className={cn(
                      "border-b border-stroke bg-page px-4 py-[9px] text-left text-xs font-semibold text-content-secondary",
                      col.align === "right" && "text-right",
                    )}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const key = rowKey(row)
                const href = rowHref?.(row)
                return (
                  <tr
                    key={key}
                    className={cn(
                      "group/row hover:bg-page [&:last-child>*]:border-b-0",
                      href && "relative cursor-pointer",
                      selectedKey === key && "bg-brand-subtle hover:bg-brand-subtle",
                    )}
                  >
                    {columns.map((col, i) => {
                      const content = col.cell(row)
                      const Cell = col.rowHeader ? "th" : "td"
                      return (
                        <Cell
                          key={col.key}
                          scope={col.rowHeader ? "row" : undefined}
                          className={cn(
                            "border-b border-stroke px-4 py-3 text-left align-middle text-content",
                            col.rowHeader && "font-semibold",
                            col.align === "right" && "text-right whitespace-nowrap tabular-nums",
                          )}
                        >
                          {href && i === 0 ? (
                            <Link
                              href={href}
                              aria-label={rowLabel?.(row)}
                              className="focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                            >
                              {content}
                            </Link>
                          ) : (
                            content
                          )}
                        </Cell>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {count && (
        <p className="text-xs leading-4 text-content-tertiary">
          {formatNumber(count.shown ?? rows.length)} dari {formatNumber(count.total)} {count.noun}
        </p>
      )}
    </div>
  )
}

/** Bold name with a muted second line, for row header cells ("SM Darmo / Jawa Timur"). */
export function CellTitle({ title, meta }: { title: ReactNode; meta?: ReactNode }) {
  return (
    <>
      {title}
      {meta && (
        <span className="block text-xs leading-4 font-normal text-content-tertiary">{meta}</span>
      )}
    </>
  )
}

/** A brand "Lihat toko ›" style link inside a cell. */
export function CellLink({ children }: { children: ReactNode }) {
  return <span className="font-medium text-brand">{children} ›</span>
}
