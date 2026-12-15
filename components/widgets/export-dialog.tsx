"use client"

import { useState, type ReactElement } from "react"

import { buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { RadioCards } from "@/components/widgets/radio-cards"

export type ExportFormat = "xlsx" | "csv"

/**
 * Export format dialog: Excel or CSV for one table, one file, streamed
 * straight to the browser. When the table has more rows than one Excel sheet
 * holds, pass `csvOnly` and only CSV is offered.
 */
export function ExportDialog({
  title,
  scope,
  hrefs,
  csvOnly = false,
  trigger,
  defaultOpen,
}: {
  /** "Ekspor data penjualan". */
  title: string
  /** "Cakupan: Jabodetabek · 7 hari terakhir". */
  scope: string
  /** Download URL per format. */
  hrefs: Partial<Record<ExportFormat, string>> & { csv: string }
  csvOnly?: boolean
  /** The button that opens the dialog; defaults to "Ekspor Excel/CSV". */
  trigger?: ReactElement
  defaultOpen?: boolean
}) {
  const excel = !csvOnly && Boolean(hrefs.xlsx)
  const [format, setFormat] = useState<ExportFormat>(excel ? "xlsx" : "csv")
  const href = format === "xlsx" && excel ? hrefs.xlsx! : hrefs.csv
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger render={trigger ?? <Button variant="outline" />}>
        {trigger ? undefined : "Ekspor Excel/CSV"}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-w-[440px]! gap-4 rounded-xl p-6 shadow-xl ring-0"
      >
        <DialogTitle className="text-lg leading-6 font-bold">{title}</DialogTitle>
        <RadioCards
          variant="plain"
          label="Format"
          value={format}
          onValueChange={(v) => setFormat(v as ExportFormat)}
          options={[
            ...(excel
              ? [{ value: "xlsx", label: "Excel (.xlsx)", description: "Satu sheet, satu tabel" }]
              : []),
            {
              value: "csv",
              label: "CSV",
              description: csvOnly
                ? "Baris terlalu banyak untuk satu sheet Excel, jadi hanya CSV"
                : "Satu file, satu tabel",
            },
          ]}
        />
        <p className="text-xs leading-4 text-content-secondary">{scope}</p>
        <div className="flex justify-end gap-2">
          <DialogClose render={<Button variant="outline" />}>Batal</DialogClose>
          <a href={href} download className={buttonVariants()}>
            Unduh
          </a>
        </div>
      </DialogContent>
    </Dialog>
  )
}
