import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import type { PreparedExport } from "@/lib/monitoring/exports";

import { ExcelTooLargeError, exportResponse } from "./write";

function table(): PreparedExport {
  async function* batches() {
    yield [["Sentosa Mart Kemang", 1_250_000, 41.6, new Date("2026-12-16T03:05:00Z"), "2026-12-20"]];
    yield [["=HYPERLINK(\"x\"), murah", -15_000, null, null, null]];
  }
  return {
    fileName: "penjualan-semua-lokasi-hari-ini",
    columns: [
      { header: "Toko", type: "text" },
      { header: "Penjualan (Rp)", type: "rupiah" },
      { header: "Porsi member (%)", type: "percent" },
      { header: "Habis sejak", type: "datetime" },
      { header: "Kedaluwarsa", type: "date" },
    ],
    rowCount: 2,
    batches: batches(),
  };
}

describe("The export download", () => {
  it("streams CSV with download headers, WIB times and formula-safe text", async () => {
    const response = exportResponse(table(), "csv");

    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="penjualan-semua-lokasi-hari-ini.csv"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toBeInstanceOf(ReadableStream);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM, so Excel reads UTF-8
    const text = new TextDecoder().decode(bytes);
    expect(text.split("\r\n")).toEqual([
      "Toko,Penjualan (Rp),Porsi member (%),Habis sejak,Kedaluwarsa",
      "Sentosa Mart Kemang,1250000,41.6,2026-12-16 10:05,2026-12-20",
      `"'=HYPERLINK(""x""), murah",-15000,,,`,
      "",
    ]);
  });

  it("streams one Excel sheet with numbers as numbers, and refuses Excel above the row limit", async () => {
    const response = exportResponse(table(), "xlsx");

    expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="penjualan-semua-lokasi-hari-ini.xlsx"');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    const sheet = workbook.worksheets[0];
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(1).values).toEqual([undefined, "Toko", "Penjualan (Rp)", "Porsi member (%)", "Habis sejak", "Kedaluwarsa"]);
    expect(sheet.getCell("B2").value).toBe(1_250_000);
    expect(sheet.getCell("C2").value).toBe(41.6);
    expect(sheet.getCell("D2").value).toEqual(new Date("2026-12-16T10:05:00Z"));
    expect(sheet.getCell("A3").value).toBe(`'=HYPERLINK("x"), murah`);

    expect(() => exportResponse(table(), "xlsx", { excelRowLimit: 1 })).toThrow(ExcelTooLargeError);
    expect(exportResponse(table(), "csv", { excelRowLimit: 1 }).status).toBe(200);
  });
});
