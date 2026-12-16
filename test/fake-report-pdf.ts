import type { ReportPdfRenderer, ReportPdfRequest } from "@/lib/monitoring/context";

export type FakeReportPdf = {
  render: ReportPdfRenderer;
  /** Every Report asked for, oldest first. */
  requests: ReportPdfRequest[];
  clear(): void;
};

/**
 * Stands in for react-pdf in service tests: returns a tiny PDF-shaped buffer
 * and records what was asked. The PDF smoke test covers real printing.
 */
export function createFakeReportPdf(): FakeReportPdf {
  const fake: FakeReportPdf = {
    requests: [],
    async render(request) {
      fake.requests.push(request);
      return Buffer.from(`%PDF-1.7\n% ${request.range.from} ${request.range.to}\n%%EOF`);
    },
    clear() {
      fake.requests.length = 0;
    },
  };
  return fake;
}
