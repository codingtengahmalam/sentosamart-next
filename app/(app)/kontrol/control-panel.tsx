"use client"

import { useRouter } from "next/navigation"
import { useActionState, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { InlineBanner } from "@/components/widgets/inline-banner"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatBusinessDay, formatDayRange, formatNumber } from "@/lib/format"
import type { PullProgress, StorePullResult } from "@/lib/monitoring/pulls"

import { checkLateStoresAction, runDueReportsAction, type LateCheckState, type ReportRunState } from "./actions"

type StoreOption = { id: number; code: string; name: string }

type Running = { storeCode: string; storeName: string; index: number; total: number; daysDone?: number; daysTotal?: number }

const OUTCOME = {
  success: { tone: "positive", label: "Berhasil" },
  failed: { tone: "negative", label: "Gagal" },
  skipped: { tone: "neutral", label: "Dilewati" },
} as const

type Kind = "sales" | "stock" | "members"
type Run = Kind | "all"
type Row = { kind: Kind; result: StorePullResult }

const KIND_LABEL: Record<Run, string> = { sales: "penjualan", stock: "stok", members: "member", all: "semua data" }

function note(kind: Kind, result: StorePullResult) {
  if (result.error) return <span className={result.outcome === "failed" ? "text-negative" : undefined}>{result.error}</span>
  const parts =
    kind === "sales"
      ? [result.firstPull ? "Riwayat 90 hari" : "Data baru sejak tarikan terakhir"]
      : kind === "stock"
        ? [result.stockoutsOpened ? `${result.stockoutsOpened} stockout baru` : "Tidak ada stockout baru"]
        : [result.firstPull ? "Semua member" : "Member baru atau berubah sejak tarikan terakhir"]
  if (result.becameConnected) parts.push("toko kini terhubung, wilayah terkunci")
  return parts.join(" · ")
}

function LateCheckBanner({ results }: { results: NonNullable<LateCheckState["results"]> }) {
  const late = results.filter((r) => r.late)
  const opened = results.filter((r) => r.opened)
  if (late.length === 0) {
    return <InlineBanner tone="positive" title={`Tidak ada toko telat (${results.length} toko terhubung diperiksa)`} />
  }
  return (
    <InlineBanner tone="warning" title={`${late.length} toko telat lebih dari 2 jam`}>
      {late.map((r) => r.storeName).join(", ")}.{" "}
      {opened.length > 0
        ? `Periode telat baru untuk ${opened.map((r) => r.storeName).join(", ")}; alert dikirim ke BI lead.`
        : "Periode telatnya sudah terbuka; tidak ada alert baru."}
    </InlineBanner>
  )
}

function ReportRunBanner({ state }: { state: ReportRunState }) {
  const results = state.results ?? []
  if (results.length === 0) {
    return <InlineBanner tone="info" title={`Tidak ada laporan terjadwal yang jatuh tempo pada ${formatBusinessDay(state.day ?? "")}`} />
  }
  const failed = results.filter((r) => r.outcome === "failed")
  const sent = results.filter((r) => r.outcome === "sent")
  const skipped = results.filter((r) => r.outcome === "skipped")
  const period = (r: (typeof results)[number]) => formatDayRange(r.from, r.to, { short: true })
  return (
    <InlineBanner
      tone={failed.length ? "warning" : "positive"}
      title={[
        sent.length && `${sent.length} laporan terkirim`,
        failed.length && `${failed.length} gagal`,
        skipped.length && `${skipped.length} sudah terkirim sebelumnya`,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <ul className="list-inside list-disc">
        {results.map((r) => (
          <li key={`${r.reportName}|${r.from}`}>
            {r.reportName} ({period(r)}):{" "}
            {r.outcome === "sent"
              ? `terkirim${r.attempts > 1 ? ` setelah ${r.attempts} percobaan` : ""}`
              : r.outcome === "skipped"
                ? "periode ini sudah terkirim, dilewati"
                : `gagal${r.attempts ? ` setelah ${r.attempts} percobaan` : ""}, ${(r.reason ?? "").replace(/\.$/, "")}. BI lead diberi tahu.`}
          </li>
        ))}
      </ul>
    </InlineBanner>
  )
}

/** "2026-12-15T10:00" for the current minute, in WIB, from the browser's clock. */
function nowInWib(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 16)
}

export function ControlPanel({ defaultReferenceTime, stores }: { defaultReferenceTime: string; stores: StoreOption[] }) {
  const router = useRouter()
  const [referenceTime, setReferenceTime] = useState(defaultReferenceTime)
  const [target, setTarget] = useState("all")
  const [running, setRunning] = useState<Running | null>(null)
  const [results, setResults] = useState<Row[]>([])
  const [run, setRun] = useState<Run>("sales")
  const [kind, setKind] = useState<Kind>("sales")
  const kindRef = useRef<Kind>("sales")
  const [error, setError] = useState<string | null>(null)
  const [lateCheck, checkLate, checking] = useActionState<LateCheckState, FormData>(checkLateStoresAction, {})
  const [reportRun, runReports, sending] = useActionState<ReportRunState, FormData>(runDueReportsAction, {})

  async function pull(next: Run) {
    setRun(next)
    setResults([])
    setError(null)
    setRunning({ storeCode: "", storeName: "", index: 0, total: 0 })
    try {
      const response = await fetch("/api/kontrol/tarik", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: next, referenceTime, storeId: target }),
      })
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error ?? `Gagal (${response.status})`)
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ""
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += value
        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""
        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line) as PullProgress | { phase: "kind"; kind: Kind } | { phase: "error"; error: string }
          if (event.phase === "kind") {
            kindRef.current = event.kind
            setKind(event.kind)
          }
          else if (event.phase === "start") setRunning({ ...event })
          else if (event.phase === "history")
            setRunning((r) => (r ? { ...r, daysDone: event.daysDone, daysTotal: event.daysTotal } : r))
          else if (event.phase === "done") {
            const row = { kind: kindRef.current, result: event.result }
            setResults((rs) => [...rs, row])
          }
          else setError(event.error)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(null)
      router.refresh()
    }
  }

  const failed = results.filter((r) => r.result.outcome === "failed").length
  const busy = running !== null || checking || sending

  return (
    <Panel
      title="Tarik data toko"
      description="Tarikan penjualan pertama sebuah toko membawa riwayat 90 hari. Tarikan stok membaca stok per batch saat waktu acuan."
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reference-time">Waktu acuan (WIB)</Label>
          <div className="flex gap-2">
            <Input
              id="reference-time"
              type="datetime-local"
              step={60}
              value={referenceTime}
              onChange={(e) => setReferenceTime(e.target.value)}
              className="w-[220px]"
            />
            <Button type="button" variant="outline" onClick={() => setReferenceTime(nowInWib())}>
              Sekarang
            </Button>
          </div>
        </div>
        <SelectField
          label="Toko"
          value={target}
          onValueChange={setTarget}
          triggerClassName="w-[260px]"
          options={[
            { value: "all", label: "Semua toko aktif" },
            ...stores.map((s) => ({ value: String(s.id), label: `${s.name} (${s.code})` })),
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => pull("all")} disabled={busy || !referenceTime}>
            {running && run === "all" ? "Menarik…" : "Tarik semua"}
          </Button>
          <Button type="button" variant="outline" onClick={() => pull("sales")} disabled={busy || !referenceTime}>
            {running && run === "sales" ? "Menarik…" : "Tarik penjualan"}
          </Button>
          <Button type="button" variant="outline" onClick={() => pull("stock")} disabled={busy || !referenceTime}>
            {running && run === "stock" ? "Menarik…" : "Tarik stok"}
          </Button>
          <Button type="button" variant="outline" onClick={() => pull("members")} disabled={busy || !referenceTime}>
            {running && run === "members" ? "Menarik…" : "Tarik member"}
          </Button>
          <form action={checkLate}>
            <input type="hidden" name="referenceTime" value={referenceTime} />
            <Button type="submit" variant="outline" disabled={busy || !referenceTime}>
              {checking ? "Memeriksa…" : "Cek toko telat"}
            </Button>
          </form>
          <form action={runReports}>
            <input type="hidden" name="referenceTime" value={referenceTime} />
            <Button type="submit" variant="outline" disabled={busy || !referenceTime}>
              {sending ? "Mengirim laporan…" : "Kirim laporan jatuh tempo"}
            </Button>
          </form>
        </div>
      </div>

      {running && running.total > 0 && (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-page px-3.5 py-3">
          <span className="font-semibold">
            Menarik {KIND_LABEL[kind]} {running.storeName} ({running.index + 1} dari {running.total} toko)
          </span>
          {running.daysTotal ? (
            <>
              <span className="text-content-secondary">
                {running.daysDone} dari {running.daysTotal} hari
              </span>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-brand transition-[width]"
                  style={{ width: `${Math.round(((running.daysDone ?? 0) / running.daysTotal) * 100)}%` }}
                />
              </div>
            </>
          ) : (
            <span className="text-content-secondary">Menghubungi sistem toko…</span>
          )}
        </div>
      )}

      {error && <InlineBanner tone="negative" title="Tarikan berhenti">{error}</InlineBanner>}
      {!running && results.length > 0 && (
        <InlineBanner
          tone={failed ? "warning" : "positive"}
          title={
            failed
              ? `${failed} dari ${results.length} tarikan gagal (${KIND_LABEL[run]})`
              : `${results.length} tarikan berhasil (${KIND_LABEL[run]})`
          }
        />
      )}

      {lateCheck.error && <InlineBanner tone="negative" title="Cek toko telat gagal">{lateCheck.error}</InlineBanner>}
      {lateCheck.results && !checking && <LateCheckBanner results={lateCheck.results} />}
      {reportRun.error && <InlineBanner tone="negative" title="Laporan jatuh tempo gagal dijalankan">{reportRun.error}</InlineBanner>}
      {reportRun.results && !sending && <ReportRunBanner state={reportRun} />}

      {results.length > 0 && (
        <DataTable<Row>
          rows={results}
          rowKey={(r) => `${r.kind}|${r.result.storeId}`}
          minWidth={640}
          columns={[
            {
              key: "store",
              header: "Toko",
              rowHeader: true,
              cell: (r) => <CellTitle title={r.result.storeName} meta={r.result.storeCode} />,
            },
            ...(run === "all"
              ? [{ key: "kind", header: "Data", cell: (r: Row) => KIND_LABEL[r.kind] }]
              : []),
            {
              key: "outcome",
              header: "Hasil",
              cell: (r) => <StatusPill tone={OUTCOME[r.result.outcome].tone}>{OUTCOME[r.result.outcome].label}</StatusPill>,
            },
            { key: "lines", header: "Baris", align: "right", cell: (r) => formatNumber(r.result.recordCount) },
            { key: "note", header: "Keterangan", cell: (r) => note(r.kind, r.result) },
          ]}
        />
      )}
    </Panel>
  )
}
