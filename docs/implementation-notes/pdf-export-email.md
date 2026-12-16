# PDF (Playwright), Excel/CSV export (ExcelJS), email (Resend SMTP via Nodemailer)

> **Superseded for PDF (2026-12-16):** PDF Reports are drawn with `@react-pdf/renderer` in-process (`lib/reports/pdf.tsx`); no Chromium, print page or print token. Section 1 below is history.

Versions (npm 2026-12-16): `playwright@1.66.0` / `playwright-core@1.66.0`, `exceljs@4.4.0` (last release; stable, CJS), `nodemailer@10.6.7` + `@types/nodemailer@8.0.2`, (`resend@6.45.0` SDK exists but spec says SMTP is fine; either works).
Next auto-externalizes `playwright`, `playwright-core`, `pg`. Add `serverExternalPackages: ['exceljs', 'pg-cursor']` (see nextjs.md).

## 1. PDF with Playwright
Design: internal print page `app/internal/report-print/page.tsx?token=…` renders Report data; token = short-lived HMAC (e.g. `PDF_SIGNING_KEY`, 2–5 min expiry, payload `{scope, from, to, exp}`) verified in the page (no session). Exclude it from the proxy login redirect. Chromium loads it over `http://127.0.0.1:${PORT}` (env `INTERNAL_BASE_URL`), never the public URL.

```ts
// lib/pdf/browser.ts  (server-only)
import { chromium, type Browser } from 'playwright'   // or 'playwright-core' (no CLI/install script)
let browserP: Promise<Browser> | null = null
function getBrowser() {
  browserP ??= chromium.launch({ headless: true }).then(b => { b.on('disconnected', () => { browserP = null }); return b })
  return browserP
}
// max 2 pages at once (spec)
let active = 0; const waiters: (() => void)[] = []
async function acquire() { if (active < 2) { active++; return } await new Promise<void>(r => waiters.push(r)); active++ }
function release() { active--; waiters.shift()?.() }

export async function renderPdf(url: string): Promise<Buffer> {
  await acquire()
  const ctx = await (await getBrowser()).newContext({ locale: 'id-ID', timezoneId: 'Asia/Jakarta' })
  try {
    const page = await ctx.newPage()
    const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 })
    if (!res?.ok()) throw new Error(`print page ${res?.status()}`)
    await page.emulateMedia({ media: 'print' })
    // optional: await page.waitForSelector('[data-report-ready]')  // set when charts finished
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true,
      margin: { top: '12mm', bottom: '14mm', left: '12mm', right: '12mm' } })
  } finally { await ctx.close(); release() }
}
```
- `page.pdf` works only in Chromium (headless). Options: `format: 'A4'`, `landscape`, `printBackground` (default **false** → brand colours/backgrounds vanish), `preferCSSPageSize` (lets `@page { size: A4; margin: … }` win), `margin`, `displayHeaderFooter` + `headerTemplate`/`footerTemplate` (classes `pageNumber`, `totalPages`; templates need inline styles and an explicit `font-size`), `outline`, `tagged`.
- Charts (Recharts) animate: disable animation in print (`isAnimationActive={false}`) or wait for a ready marker. Fonts: self-host Inter (next/font) so no external fetch; `networkidle` waits for it.
- Cache Components: print page reads `searchParams` → put body under `<Suspense>`; prerendering would otherwise fail the build. Suspense streaming is fine for Playwright once `networkidle`/ready marker.
- Next dev quirk: dev mode compiles on first hit, can exceed timeouts — warm the route or raise timeout in dev.
- Route handler returns `new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="laporan-….pdf"' } })` — Buffer is fine as BodyInit (or `new Uint8Array(pdf)` if TS complains).
- Reuse one browser for the process; new context per job. Close contexts in `finally` or memory leaks. Consider closing the browser on SIGTERM.
- Test (spec): one smoke test that a PDF is produced → assert bytes start with `%PDF-`. Needs Chromium installed locally: `bunx playwright install chromium` (or `--only-shell`).

### Chromium in Docker
- Option A (simplest): base image `mcr.microsoft.com/playwright:v1.66.0-noble` (Node + all browsers + deps; big ~2GB). Pin tag to the exact npm version.
- Option B (smaller, recommended): `node:26-bookworm-slim` runtime stage +
  ```dockerfile
  ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
  RUN npx -y playwright@1.66.0 install --with-deps --only-shell chromium && rm -rf /var/lib/apt/lists/*
  ```
  `--with-deps` installs apt libs (needs root, Debian/Ubuntu). `--only-shell` installs just `chromium-headless-shell` (what headless launch uses). The CLI version MUST equal the `playwright`/`playwright-core` version in package.json or launch fails with "Executable doesn't exist" — pin exact (no `^`).
- Set the same `PLAYWRIGHT_BROWSERS_PATH` at runtime. Standalone output does not trace browser binaries.
- Running as root: Playwright launches Chromium with sandbox off by default (`chromiumSandbox: false`), so it works as root or non-root without seccomp tweaks. If you run as non-root user, make `/ms-playwright` readable.
- Compose: `init: true`, `ipc: host` (or `shm_size: 1gb`) — Chromium crashes on Docker's 64MB `/dev/shm` otherwise.
- Fonts: slim images lack fonts; bundled web font covers text, but install `fonts-noto-color-emoji`/`fonts-liberation` if fallback glyphs appear.

## 2. Excel / CSV streaming export
Verified: ExcelJS `WorkbookWriter` → `PassThrough` → `Readable.toWeb` → `new Response(...)` produced a valid 50k-row xlsx on Node 26 and bun.
```ts
import ExcelJS from 'exceljs'
import { PassThrough, Readable } from 'node:stream'

export const EXCEL_MAX_ROWS = 1_048_576 - 1        // sheet limit incl. header row

export function xlsxResponse(filename: string, columns: { header: string; key: string; width?: number }[], rows: AsyncIterable<Record<string, unknown>>) {
  const out = new PassThrough()
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: true, useSharedStrings: false })
  const ws = wb.addWorksheet('Data')
  ws.columns = columns
  ;(async () => {
    try {
      let i = 0
      for await (const r of rows) {
        ws.addRow(r).commit()
        if (++i % 1000 === 0) await new Promise(setImmediate)   // yield; let zip flush
      }
      ws.commit(); await wb.commit()                // wb.commit ends `out`
    } catch (e) { out.destroy(e as Error) }          // aborts the HTTP response
  })()
  return new Response(Readable.toWeb(out) as ReadableStream, { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}.xlsx"`,
    'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } })
}
```
- Must call `row.commit()`, then `worksheet.commit()`, then `await workbook.commit()`; forgetting any = truncated/corrupt file.
- `useSharedStrings: false` keeps memory flat (shared strings table is held in memory). Styles: set `numFmt` per column (e.g. `'#,##0'` for Rupiah ints) via `ws.columns[i].style` or `ws.getColumn(k).numFmt` before rows.
- Write numbers as numbers (convert pg string bigints with `Number()`), dates as JS Date (or WIB strings), else Excel shows text.
- Backpressure: ExcelJS buffers internally; we can't see the socket's pressure. Pulling cursor batches of ~1000 and yielding keeps memory bounded at demo volumes. For strict backpressure, CSV path below is pull-based.
- If client disconnects, the web stream cancels → `out` gets destroyed → our loop should stop; make the row source (cursor generator) release its pg client in `finally` (generator `return()` is called when `for await` exits).
- Spec: before streaming, `count(*)` the query; if > `EXCEL_MAX_ROWS`, only offer CSV (UI) and reject xlsx (400). Do the count + the scope check before returning the Response so errors produce a proper status.

### CSV (pull-based, true backpressure)
```ts
const enc = new TextEncoder()
function csvCell(v: unknown) {
  if (v == null) return ''
  let s = v instanceof Date ? v.toISOString() : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`              // CSV/formula injection guard (names, product names)
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export function csvResponse(filename: string, header: string[], rows: AsyncGenerator<unknown[]>) {
  const stream = new ReadableStream<Uint8Array>({
    start(c) { c.enqueue(enc.encode('﻿' + header.map(csvCell).join(',') + '\r\n')) }, // BOM → Excel reads UTF-8
    async pull(c) { const { value, done } = await rows.next(); done ? c.close() : c.enqueue(enc.encode(value.map(csvCell).join(',') + '\r\n')) },
    async cancel() { await rows.return(undefined) },     // releases cursor client
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}.csv"`, 'Cache-Control': 'no-store' } })
}
```
- Pull one cursor batch per `pull` (enqueue a joined chunk of 1000 lines) rather than one line per pull for speed.
- Indonesian Excel uses `;` list separator — a comma CSV opens as one column on id-ID Excel. Accept (spec says CSV), or document "Data > From Text". Don't format numbers with `.` thousands separators in CSV; emit raw numbers.
- Note `minus` guard: negative numbers (returns) start with `-`; apply the injection guard only to text columns, not numeric ones.

## 3. Email: Resend via SMTP + Nodemailer
```ts
// lib/email/send.ts — the single send function (tests swap it for an in-memory outbox)
import nodemailer from 'nodemailer'
const transport = nodemailer.createTransport({
  host: 'smtp.resend.com', port: 465, secure: true,          // or 587/2587 with secure:false (STARTTLS); 2465 also implicit TLS
  auth: { user: 'resend', pass: process.env.RESEND_API_KEY },
})
export async function sendEmail(m: { to: string | string[]; subject: string; html: string; text?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[]; idempotencyKey?: string }) {
  await transport.sendMail({ from: process.env.EMAIL_FROM /* "Sentosa Mart <monitoring@verified-domain>" */,
    to: m.to, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments,
    headers: m.idempotencyKey ? { 'Resend-Idempotency-Key': m.idempotencyKey } : undefined })
}
```
- SMTP: host `smtp.resend.com`, user `resend`, password = API key. Implicit TLS ports 465/2465; STARTTLS 25/587/2587. Some VPS providers block 25/465/587 outbound → 2465/2587 exist for that.
- `from` must be on a Resend-verified domain (spec: from config, never `@sentosamart.example`). Without a verified domain, Resend only allows `onboarding@resend.dev` → to the account owner's address.
- Test recipients: `delivered@resend.dev`, `bounced@resend.dev`, `complained@resend.dev`, `suppressed@resend.dev`; `+label` works on the first three (`delivered+bilead@resend.dev`) — use for seeded users.
- Idempotency: `Resend-Idempotency-Key` header supported over SMTP — use e.g. `report-delivery:<id>:<attempt>` or `alert:<id>`; our DB "recorded once" rule is still the main guard.
- Attachments: `{ filename: 'laporan.pdf', content: pdfBuffer, contentType: 'application/pdf' }`. Resend total email size limit is 40MB after encoding (keep PDFs small).
- Nodemailer `sendMail` resolves after the SMTP server accepts; it throws on auth/connection errors → that's the Report Delivery "failed attempt" (retry up to 3 times straight away per spec).
- Rate limit = Resend API limit (default a few req/s per team); sending one email per recipient in a loop can hit 429-like SMTP errors — send one email with multiple `to` or add small delay.
- Tests: `vi.mock('@/lib/email/send')` or inject an outbox implementation; never hit SMTP. For a local manual check, `nodemailer.createTransport({ jsonTransport: true })` returns the composed message without sending.
