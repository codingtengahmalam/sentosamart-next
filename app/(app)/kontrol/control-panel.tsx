"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { InlineBanner } from "@/components/widgets/inline-banner"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatNumber } from "@/lib/format"
import type { PullProgress, StorePullResult } from "@/lib/monitoring/pulls"

type StoreOption = { id: number; code: string; name: string }

type Running = { storeCode: string; storeName: string; index: number; total: number; daysDone?: number; daysTotal?: number }

const OUTCOME = {
  success: { tone: "positive", label: "Berhasil" },
  failed: { tone: "negative", label: "Gagal" },
  skipped: { tone: "neutral", label: "Dilewati" },
} as const

function note(result: StorePullResult) {
  if (result.error) return <span className={result.outcome === "failed" ? "text-negative" : undefined}>{result.error}</span>
  const parts = [result.firstPull ? "Riwayat 90 hari" : "Data baru sejak tarikan terakhir"]
  if (result.becameConnected) parts.push("toko kini terhubung, wilayah terkunci")
  return parts.join(" · ")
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
  const [results, setResults] = useState<StorePullResult[]>([])
  const [error, setError] = useState<string | null>(null)

  async function pullSales() {
    setResults([])
    setError(null)
    setRunning({ storeCode: "", storeName: "", index: 0, total: 0 })
    try {
      const response = await fetch("/api/kontrol/tarik-penjualan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ referenceTime, storeId: target }),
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
          const event = JSON.parse(line) as PullProgress | { phase: "error"; error: string }
          if (event.phase === "start") setRunning({ ...event })
          else if (event.phase === "history")
            setRunning((r) => (r ? { ...r, daysDone: event.daysDone, daysTotal: event.daysTotal } : r))
          else if (event.phase === "done") setResults((rs) => [...rs, event.result])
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

  const failed = results.filter((r) => r.outcome === "failed").length

  return (
    <Panel title="Tarik penjualan" description="Toko yang belum pernah ditarik membawa riwayat 90 hari pada tarikan pertamanya.">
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
        <Button type="button" onClick={pullSales} disabled={running !== null || !referenceTime}>
          {running ? "Menarik…" : "Tarik penjualan"}
        </Button>
      </div>

      {running && running.total > 0 && (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-page px-3.5 py-3">
          <span className="font-semibold">
            Menarik {running.storeName} ({running.index + 1} dari {running.total} toko)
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
          title={failed ? `${failed} dari ${results.length} toko gagal ditarik` : `${results.length} toko berhasil ditarik`}
        />
      )}

      {results.length > 0 && (
        <DataTable<StorePullResult>
          rows={results}
          rowKey={(r) => String(r.storeId)}
          minWidth={640}
          columns={[
            { key: "store", header: "Toko", rowHeader: true, cell: (r) => <CellTitle title={r.storeName} meta={r.storeCode} /> },
            {
              key: "outcome",
              header: "Hasil",
              cell: (r) => <StatusPill tone={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</StatusPill>,
            },
            { key: "lines", header: "Baris", align: "right", cell: (r) => formatNumber(r.recordCount) },
            { key: "note", header: "Keterangan", cell: note },
          ]}
        />
      )}
    </Panel>
  )
}
