import "server-only";

import ExcelJS from "exceljs";
import { PassThrough, Readable } from "node:stream";

import type { ExportColumn, ExportValue, PreparedExport } from "@/lib/monitoring/exports";

import { EXCEL_MAX_ROWS, type ExportFormat } from "./limits";

const WIB_OFFSET_MS = 7 * 3_600_000;

/** `2026-12-16 10:05` in WIB. */
function wibDateTime(instant: Date): string {
  return new Date(instant.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

/** A text cell that a spreadsheet would read as a formula gets a leading quote. */
function guardText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csvCell(value: ExportValue, column: ExportColumn): string {
  if (value === null) return "";
  let text: string;
  if (value instanceof Date) text = wibDateTime(value);
  else if (typeof value === "number") text = String(value);
  else text = column.type === "text" ? guardText(value) : value;
  return /[",\r\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvLine = (values: ExportValue[], columns: ExportColumn[]) =>
  `${values.map((v, i) => csvCell(v, columns[i])).join(",")}\r\n`;

/** CSV with a BOM (so Excel reads UTF-8), pulled one batch of rows at a time. */
function csvStream(table: PreparedExport): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const batches = table.batches[Symbol.asyncIterator]();
  const header = table.columns.map((c) => ({ header: c.header, type: "text" as const }));
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`\uFEFF${csvLine(table.columns.map((c) => c.header), header)}`));
    },
    async pull(controller) {
      const { value, done } = await batches.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value.map((row) => csvLine(row, table.columns)).join("")));
    },
    async cancel() {
      await batches.return?.();
    },
  });
}

const NUMBER_FORMAT: Partial<Record<ExportColumn["type"], string>> = {
  integer: "#,##0",
  rupiah: "#,##0",
  percent: "0.0",
  datetime: "yyyy-mm-dd hh:mm",
};

function xlsxCell(value: ExportValue, column: ExportColumn): ExcelJS.CellValue {
  if (value === null) return null;
  // Excel has no time zones: write the WIB wall-clock time.
  if (value instanceof Date) return new Date(value.getTime() + WIB_OFFSET_MS);
  if (typeof value === "string" && column.type === "text") return guardText(value);
  return value;
}

/** One sheet written with ExcelJS's streaming writer, a batch of rows at a time. */
function xlsxStream(table: PreparedExport): ReadableStream<Uint8Array> {
  const out = new PassThrough();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: true, useSharedStrings: false });
  const sheet = workbook.addWorksheet("Data");
  sheet.columns = table.columns.map((c, i) => ({
    header: c.header,
    key: String(i),
    width: Math.min(40, Math.max(12, c.header.length + 2)),
    style: NUMBER_FORMAT[c.type] ? { numFmt: NUMBER_FORMAT[c.type] } : undefined,
  }));
  sheet.getRow(1).font = { bold: true };
  void (async () => {
    try {
      for await (const rows of table.batches) {
        if (out.destroyed) return;
        for (const row of rows) sheet.addRow(row.map((v, i) => xlsxCell(v, table.columns[i]))).commit();
        await new Promise((resolve) => setImmediate(resolve));
      }
      sheet.commit();
      await workbook.commit();
    } catch (error) {
      out.destroy(error instanceof Error ? error : new Error(String(error)));
    }
  })();
  return Readable.toWeb(out) as ReadableStream<Uint8Array>;
}

/** Asked for Excel with more rows than one sheet holds. */
export class ExcelTooLargeError extends Error {
  constructor() {
    super("Baris terlalu banyak untuk satu sheet Excel. Unduh sebagai CSV.");
  }
}

const CONTENT_TYPE: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * The download of one prepared table: streamed straight into the response,
 * as CSV or as one Excel sheet. Excel is refused above the sheet's row limit.
 */
export function exportResponse(
  table: PreparedExport,
  format: ExportFormat,
  options: { excelRowLimit?: number } = {},
): Response {
  if (format === "xlsx" && table.rowCount > (options.excelRowLimit ?? EXCEL_MAX_ROWS)) throw new ExcelTooLargeError();
  const body = format === "xlsx" ? xlsxStream(table) : csvStream(table);
  return new Response(body, {
    headers: {
      "Content-Type": CONTENT_TYPE[format],
      "Content-Disposition": `attachment; filename="${table.fileName}.${format}"`,
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
