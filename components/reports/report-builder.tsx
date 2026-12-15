"use client"

import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { DateRangeInputs, type DayRange } from "@/components/widgets/date-range-inputs"
import { InlineBanner } from "@/components/widgets/inline-banner"
import { Panel } from "@/components/widgets/panel"
import { RadioCards } from "@/components/widgets/radio-cards"
import { SelectField } from "@/components/widgets/select-field"
import { formatDayRange } from "@/lib/format"

export type ReportScopeChoice = "semua" | "wilayah" | "toko"

export type ReportBuilderValues = {
  cakupan: ReportScopeChoice
  wilayah?: string
  toko?: string
  dari?: string
  sampai?: string
}

/** The six sections of every Report (board 06, "Isi laporan"). */
const CONTENTS = [
  "Total penjualan dan perubahan dari periode sebelumnya",
  "Penjualan per wilayah, atau per toko",
  "10 produk terlaris dan 10 paling sepi",
  "Kejadian stockout dan produk hampir kedaluwarsa",
  "Jumlah member dan porsi penjualan member",
  "Toko yang datanya telat selama periode",
]

type Status =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "done"; fileName: string; href: string }
  | { kind: "failed"; message: string; rangeTooLong: boolean }

/**
 * "Buat laporan PDF" (board 06, failure state on board 16): scope cards,
 * dates and the contents list. "Buat PDF" asks the server for the PDF and
 * downloads it; a refusal shows "Laporan gagal dibuat".
 */
export function ReportBuilder({
  scopes,
  regions,
  stores,
  initial,
  min,
  max,
}: {
  /** The scope cards this user may pick, e.g. only "toko" for a Store Manager. */
  scopes: ReportScopeChoice[]
  regions: { id: number; name: string }[]
  stores: { id: number; name: string; regionName: string }[]
  initial: ReportBuilderValues
  /** First and last day with data that may be asked for. */
  min?: string
  max: string
}) {
  const [cakupan, setCakupan] = useState<ReportScopeChoice>(scopes.includes(initial.cakupan) ? initial.cakupan : scopes[0])
  const [wilayah, setWilayah] = useState(initial.wilayah ?? (regions.length === 1 ? String(regions[0].id) : undefined))
  const [toko, setToko] = useState(initial.toko ?? (stores.length === 1 ? String(stores[0].id) : undefined))
  const [range, setRange] = useState<DayRange>({ from: initial.dari, to: initial.sampai })
  const [status, setStatus] = useState<Status>({ kind: "idle" })
  const datesRef = useRef<HTMLDivElement>(null)

  const scopeLabel =
    cakupan === "semua"
      ? "Semua lokasi"
      : cakupan === "wilayah"
        ? (regions.find((r) => String(r.id) === wilayah)?.name ?? "Satu wilayah")
        : (stores.find((s) => String(s.id) === toko)?.name ?? "Satu toko")
  const missing =
    !range.from || !range.to
      ? "Pilih tanggal dari dan sampai."
      : cakupan === "wilayah" && !wilayah
        ? "Pilih wilayahnya."
        : cakupan === "toko" && !toko
          ? "Pilih tokonya."
          : null

  async function generate() {
    if (missing) return
    if (status.kind === "done") URL.revokeObjectURL(status.href)
    setStatus({ kind: "working" })
    const form = new FormData()
    form.set("cakupan", cakupan)
    if (cakupan === "wilayah" && wilayah) form.set("wilayah", wilayah)
    if (cakupan === "toko" && toko) form.set("toko", toko)
    form.set("dari", range.from!)
    form.set("sampai", range.to!)
    try {
      const response = await fetch("/api/laporan", { method: "POST", body: form })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string; code?: string } | null
        setStatus({
          kind: "failed",
          message: body?.error ?? "Server tidak bisa membuat PDF saat ini. Coba lagi sebentar lagi.",
          rangeTooLong: body?.code === "range_too_long",
        })
        return
      }
      const fileName =
        /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "laporan.pdf"
      const href = URL.createObjectURL(await response.blob())
      const link = document.createElement("a")
      link.href = href
      link.download = fileName
      link.click()
      setStatus({ kind: "done", fileName, href })
    } catch {
      setStatus({ kind: "failed", message: "Koneksi terputus. Coba lagi.", rangeTooLong: false })
    }
  }

  const changeRange = () => {
    setStatus({ kind: "idle" })
    datesRef.current?.querySelector("button")?.focus()
  }

  return (
    <Panel
      title="Buat laporan PDF"
      description={
        status.kind === "failed" && range.from && range.to
          ? `${scopeLabel} · ${formatDayRange(range.from, range.to, { short: true })}`
          : undefined
      }
    >
      {status.kind === "failed" ? (
        <div className="flex flex-col gap-3">
          <InlineBanner tone="negative" title="Laporan gagal dibuat">
            {status.message}
          </InlineBanner>
          <div className="flex flex-wrap gap-2">
            <Button onClick={generate}>Coba lagi</Button>
            <Button variant="outline" onClick={changeRange}>
              {status.rangeTooLong ? "Ubah rentang" : "Ubah pilihan"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <RadioCards
            label="Cakupan"
            value={cakupan}
            onValueChange={(value) => {
              setCakupan(value as ReportScopeChoice)
              setStatus({ kind: "idle" })
            }}
            options={scopes.map((value) => ({
              value,
              label: value === "semua" ? "Semua toko" : value === "wilayah" ? "Satu wilayah" : "Satu toko",
            }))}
          />
          {cakupan === "wilayah" && regions.length > 1 && (
            <SelectField
              label="Wilayah"
              value={wilayah ?? ""}
              onValueChange={setWilayah}
              options={regions.map((r) => ({ value: String(r.id), label: r.name }))}
            />
          )}
          {cakupan === "toko" && stores.length > 1 && (
            <SelectField
              label="Toko"
              value={toko ?? ""}
              onValueChange={setToko}
              options={stores.map((s) => ({ value: String(s.id), label: `${s.name} · ${s.regionName}` }))}
            />
          )}
          <div ref={datesRef}>
            <DateRangeInputs
              value={range}
              min={min}
              max={max}
              onValueChange={(next) => {
                setRange(next)
                setStatus({ kind: "idle" })
              }}
            />
          </div>
          <div className="rounded-lg bg-page px-3.5 py-3">
            <p className="font-medium">Isi laporan</p>
            <ol className="mt-1 list-inside list-decimal text-content-secondary">
              {CONTENTS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
            <p className="mt-2 text-xs leading-4 text-content-tertiary">Satu PDF mencakup paling lama 3 bulan.</p>
          </div>
          {status.kind === "done" && (
            <InlineBanner
              tone="positive"
              title="Laporan siap"
              action={
                <a href={status.href} download={status.fileName} className="font-semibold text-brand underline">
                  Unduh lagi
                </a>
              }
            >
              {status.fileName}
            </InlineBanner>
          )}
          <Button size="lg" className="w-full" disabled={Boolean(missing) || status.kind === "working"} onClick={generate}>
            {status.kind === "working" ? "Membuat PDF…" : "Buat PDF"}
          </Button>
          {missing && status.kind === "idle" && <p className="-mt-2 text-xs text-content-tertiary">{missing}</p>}
        </>
      )}
    </Panel>
  )
}
