import { describe, expect, it } from "vitest";

import { pullEverything } from "@/lib/monitoring/pulls";
import { reportData } from "@/lib/monitoring/reports";
import { ctx } from "@/test/context";
import { ALL_STORES_READER, givenDemoLocations } from "@/test/fixtures";

import { renderReportPdf } from "./pdf";

/** Smoke test outside the service seam (spec #1): react-pdf draws a PDF from Report data. */
describe("The PDF Report", () => {
  it("prints from Report data", { timeout: 60_000 }, async () => {
    await givenDemoLocations(ctx);
    const now = new Date("2026-12-15T10:00:00+07:00");
    await pullEverything(ctx, { allStores: true }, now);
    const data = await reportData(ctx, ALL_STORES_READER, { scope: { kind: "all" }, range: { from: "2026-12-01", to: "2026-12-14" } }, now);

    const pdf = await renderReportPdf(data);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
  });
});
