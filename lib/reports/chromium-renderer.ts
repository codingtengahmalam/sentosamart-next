import "server-only";

import type { ReportPdfRenderer } from "@/lib/monitoring/context";

import { renderReportPdf } from "./pdf";
import { signPrintToken } from "./print-token";

/**
 * The app's PDF renderer: Chromium opens the internal print page at
 * `internalUrl` with a freshly signed token.
 */
export function chromiumReportRenderer(options: {
  internalUrl: string;
  signingKey: string;
  executablePath?: string;
}): ReportPdfRenderer {
  return async (request) => {
    const token = signPrintToken(request, options.signingKey, new Date());
    return renderReportPdf(
      { url: `${options.internalUrl}/internal/report-print?token=${encodeURIComponent(token)}` },
      { executablePath: options.executablePath },
    );
  };
}
