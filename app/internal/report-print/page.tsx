import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { ReportDocument } from "@/components/reports/report-document"
import { readConfig } from "@/lib/config"
import { NotFoundError } from "@/lib/monitoring/errors"
import { buildReportData, resolveAuthorisedScope } from "@/lib/monitoring/reports"
import { verifyPrintToken } from "@/lib/reports/print-token"
import { appContext } from "@/lib/server/context"

export const metadata: Metadata = { title: "Laporan monitoring", robots: { index: false } }

/**
 * The internal print page Chromium turns into the PDF Report. It has no
 * session: it opens only with a short-lived signed token, whose scope was
 * checked against the asking user when it was signed.
 */
export default function ReportPrintPage({ searchParams }: PageProps<"/internal/report-print">) {
  return (
    <Suspense>
      <Report searchParams={searchParams} />
    </Suspense>
  )
}

async function Report({ searchParams }: { searchParams: PageProps<"/internal/report-print">["searchParams"] }) {
  await connection()
  const { token } = await searchParams
  const request = typeof token === "string" ? verifyPrintToken(token, readConfig().reportSigningKey, new Date()) : null
  if (!request) notFound()
  const ctx = appContext()
  const resolved = await resolveAuthorisedScope(ctx, request.scope).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound()
    throw error
  })
  const data = await buildReportData(ctx, resolved, request.range, {
    at: new Date(request.generatedAt),
    by: request.generatedBy,
  })
  return (
    <main className="bg-surface p-0">
      <ReportDocument data={data} />
    </main>
  )
}
