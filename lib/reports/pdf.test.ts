import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it } from "vitest";

import { ReportDocument } from "@/components/reports/report-document";
import { pullEverything } from "@/lib/monitoring/pulls";
import { reportData } from "@/lib/monitoring/reports";
import { ctx } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations } from "@/test/fixtures";

import { closeReportBrowser, renderReportPdf } from "./pdf";

/**
 * Smoke test outside the service seam (spec #1): Chromium prints a PDF from
 * Report data. Needs Chromium: `bunx playwright-core install --only-shell
 * chromium`, or CHROMIUM_EXECUTABLE_PATH.
 */
describe("The PDF Report", () => {
  afterAll(closeReportBrowser);

  it("prints from Report data", { timeout: 60_000 }, async () => {
    await givenDemoLocations(ctx);
    const now = new Date("2026-12-15T10:00:00+07:00");
    await pullEverything(ctx, { allStores: true }, now);
    const data = await reportData(ctx, ALL_STORES_READER, { scope: { kind: "all" }, range: { from: "2026-12-01", to: "2026-12-14" } }, now);
    const html = `<!doctype html><html lang="id"><body>${renderToStaticMarkup(createElement(ReportDocument, { data }))}</body></html>`;
    expect(html).toContain("Laporan monitoring");

    const pdf = await renderReportPdf({ html }, { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
  });
});
