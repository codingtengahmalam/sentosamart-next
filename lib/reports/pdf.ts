import "server-only";

import { chromium, type Browser } from "playwright-core";

/** Spec #1: at most 2 browser pages render at once. */
export const MAX_RENDERING_PAGES = 2;
const RENDER_TIMEOUT_MS = 30_000;

let browser: Promise<Browser> | null = null;

/** One Chromium per process, launched on first use and again if it dies. */
function getBrowser(executablePath: string | undefined): Promise<Browser> {
  browser ??= chromium
    .launch({ executablePath })
    .then((b) => {
      b.on("disconnected", () => {
        browser = null;
      });
      return b;
    })
    .catch((error: unknown) => {
      browser = null;
      throw error;
    });
  return browser;
}

/** Closes the shared browser (tests, shutdown). */
export async function closeReportBrowser(): Promise<void> {
  const open = browser;
  browser = null;
  await (await open?.catch(() => null))?.close();
}

let rendering = 0;
const waiting: (() => void)[] = [];

async function acquire() {
  if (rendering >= MAX_RENDERING_PAGES) await new Promise<void>((resolve) => waiting.push(resolve));
  rendering += 1;
}

function release() {
  rendering -= 1;
  waiting.shift()?.();
}

const FOOTER = `
  <div style="width:100%;padding:0 12mm;display:flex;justify-content:space-between;font-family:Inter,Arial,sans-serif;font-size:9px;color:#737373">
    <span>Dibuat otomatis oleh modul monitoring Sentosa Mart</span>
    <span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span>
  </div>`;

/**
 * Prints a Report to an A4 PDF: from the internal print page (`url`), or from
 * ready HTML (`html`, the smoke test). Waits for `[data-report-ready]`.
 */
export async function renderReportPdf(
  source: { url: string } | { html: string },
  options: { executablePath?: string } = {},
): Promise<Buffer> {
  await acquire();
  try {
    const context = await (await getBrowser(options.executablePath)).newContext({
      locale: "id-ID",
      timezoneId: "Asia/Jakarta",
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(RENDER_TIMEOUT_MS);
      if ("url" in source) {
        const response = await page.goto(source.url, { waitUntil: "load" });
        if (!response?.ok()) throw new Error(`The print page answered ${response?.status() ?? "nothing"}`);
      } else {
        await page.setContent(source.html, { waitUntil: "load" });
      }
      await page.waitForSelector("[data-report-ready]");
      await page.evaluate(() => document.fonts.ready);
      await page.emulateMedia({ media: "print" });
      return await page.pdf({
        format: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate: FOOTER,
        margin: { top: "14mm", bottom: "16mm", left: "12mm", right: "12mm" },
      });
    } finally {
      await context.close();
    }
  } finally {
    release();
  }
}
