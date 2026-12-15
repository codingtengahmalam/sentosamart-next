import { ExportDialog } from "@/components/widgets/export-dialog"
import { EXCEL_MAX_ROWS } from "@/lib/exports/limits"

/**
 * "Ekspor Excel/CSV" for one table: opens the format dialog (board 16) and
 * downloads from `/api/ekspor/<table>` with the page's own parameters, so the
 * file holds the rows the page shows, within the user's scope.
 */
export function ExportButton({
  table,
  params = {},
  title,
  scope,
  rowCount,
}: {
  table: string
  /** The page's filters: `wilayah`, `toko`, `periode`, `cari`, … Empty values are left out. */
  params?: Record<string, string | number | undefined>
  /** "Ekspor data penjualan". */
  title: string
  /** "Jabodetabek · 7 hari terakhir". */
  scope: string
  /** Rows in the whole table; above one Excel sheet only CSV is offered. */
  rowCount?: number
}) {
  const href = (format: "xlsx" | "csv") => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
    query.set("format", format)
    return `/api/ekspor/${table}?${query.toString()}`
  }
  return (
    <ExportDialog
      title={title}
      scope={`Cakupan: ${scope}`}
      hrefs={{ xlsx: href("xlsx"), csv: href("csv") }}
      csvOnly={rowCount !== undefined && rowCount > EXCEL_MAX_ROWS}
    />
  )
}
