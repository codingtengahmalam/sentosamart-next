import "server-only";

import path from "node:path";

import { Font, renderToBuffer } from "@react-pdf/renderer";

import { ReportDocument } from "@/components/reports/report-document";
import type { MonitoringContext, ReportPdfRenderer } from "@/lib/monitoring/context";
import { buildReportData, resolveAuthorisedScope, type ReportData } from "@/lib/monitoring/reports";

// Read from disk at render time; next.config.ts traces this folder into the routes that print.
const fonts = path.join(process.cwd(), "lib/reports/fonts");
Font.register({
  family: "Inter",
  fonts: [
    { src: path.join(fonts, "Inter-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fonts, "Inter-Medium.ttf"), fontWeight: 500 },
    { src: path.join(fonts, "Inter-SemiBold.ttf"), fontWeight: 600 },
  ],
});
// Indonesian words must not be split with English hyphenation rules.
Font.registerHyphenationCallback((word) => [word]);

/** A Report as A4 PDF bytes. */
export function renderReportPdf(data: ReportData): Promise<Buffer> {
  return renderToBuffer(<ReportDocument data={data} />);
}

/** The app's PDF renderer: builds the Report data and draws it in-process. */
export function reactPdfReportRenderer(context: () => MonitoringContext): ReportPdfRenderer {
  return async (request) => {
    const ctx = context();
    const resolved = await resolveAuthorisedScope(ctx, request.scope);
    const data = await buildReportData(ctx, resolved, request.range, {
      at: new Date(request.generatedAt),
      by: request.generatedBy,
    });
    return renderReportPdf(data);
  };
}
