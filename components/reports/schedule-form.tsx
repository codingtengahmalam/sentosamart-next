"use client"

import { XIcon } from "lucide-react"
import Link from "next/link"
import { useActionState, useId, useMemo, useState } from "react"

import { FormMessage } from "@/components/forms/form-message"
import { TextField } from "@/components/forms/text-field"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Panel } from "@/components/widgets/panel"
import { RadioCards } from "@/components/widgets/radio-cards"
import { SegmentedControl } from "@/components/widgets/segmented-control"
import { SelectField } from "@/components/widgets/select-field"

import type { ReportScopeChoice } from "./report-builder"

export type ScheduleFormState = { error?: string; field?: string }

/** A user who may be picked as a recipient when their Location Scope covers the Report's scope. */
export type RecipientCandidate = {
  id: string
  name: string
  email: string
  roleLabel: string
  /** "all" for BI roles; otherwise the Region or Store they see. */
  sees: { kind: "all" } | { kind: "region"; regionId: number } | { kind: "store"; storeId: number }
}

export type ScheduleValues = {
  id?: number
  name: string
  cadence: "daily" | "weekly" | "monthly"
  cakupan: ReportScopeChoice
  wilayah?: string
  toko?: string
  recipientIds: string[]
}

const CADENCES = [
  { value: "daily", label: "Harian", data: "Hari sebelumnya", due: "Setiap hari" },
  { value: "weekly", label: "Mingguan", data: "Senin sampai Minggu minggu lalu", due: "Setiap Senin" },
  { value: "monthly", label: "Bulanan", data: "Bulan kalender sebelumnya", due: "Setiap tanggal 1" },
] as const

/**
 * New or edit Scheduled Report (board 10, adapted): name, frequency, scope
 * and recipients. Recipients are offered only among users whose scope covers
 * the Report's; the server checks again.
 */
export function ScheduleForm({
  action,
  initial,
  regions,
  stores,
  candidates,
  nextDue,
}: {
  action: (state: ScheduleFormState, form: FormData) => Promise<ScheduleFormState>
  initial: ScheduleValues
  regions: { id: number; name: string }[]
  stores: { id: number; name: string; regionId: number; regionName: string }[]
  candidates: RecipientCandidate[]
  /** Next due Business Day per cadence, already formatted. */
  nextDue: Record<ScheduleValues["cadence"], string>
}) {
  const [state, formAction, saving] = useActionState(action, {})
  const [cadence, setCadence] = useState(initial.cadence)
  const [cakupan, setCakupan] = useState<ReportScopeChoice>(initial.cakupan)
  const [wilayah, setWilayah] = useState(initial.wilayah)
  const [toko, setToko] = useState(initial.toko)
  const [picked, setPicked] = useState<string[]>(initial.recipientIds)
  const [query, setQuery] = useState("")
  const searchId = useId()

  const eligible = useMemo(() => {
    const storeRegion = new Map(stores.map((s) => [String(s.id), s.regionId]))
    const regionId = cakupan === "wilayah" ? Number(wilayah) : cakupan === "toko" ? storeRegion.get(toko ?? "") : undefined
    return candidates.filter((c) => {
      if (c.sees.kind === "all") return true
      if (cakupan === "semua") return false
      if (c.sees.kind === "region") return regionId !== undefined && c.sees.regionId === regionId
      return cakupan === "toko" && String(c.sees.storeId) === toko
    })
  }, [candidates, stores, cakupan, wilayah, toko])
  const eligibleIds = new Set(eligible.map((c) => c.id))
  // Recipients the scope no longer covers drop out of the selection.
  const chosen = picked.filter((id) => eligibleIds.has(id))
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const needle = query.trim().toLowerCase()
  const suggestions = eligible.filter(
    (c) => !chosen.includes(c.id) && (!needle || c.name.toLowerCase().includes(needle) || c.email.toLowerCase().includes(needle)),
  )
  const cadenceInfo = CADENCES.find((c) => c.value === cadence)!

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Panel>
        <form action={formAction} className="flex flex-col gap-5">
          {initial.id && <input type="hidden" name="id" value={initial.id} />}
          <input type="hidden" name="cadence" value={cadence} />
          <TextField
            label="Nama laporan"
            name="name"
            defaultValue={initial.name}
            placeholder="Penjualan harian Jawa Timur"
            maxLength={100}
            required
            invalid={state.field === "name"}
          />
          <div className="flex flex-col gap-1.5">
            <span className="font-medium">Frekuensi</span>
            <SegmentedControl
              label="Frekuensi"
              value={cadence}
              onValueChange={(value) => setCadence(value as ScheduleValues["cadence"])}
              options={CADENCES.map((c) => ({ value: c.value, label: c.label }))}
            />
          </div>
          <RadioCards
            label="Cakupan"
            variant="plain"
            name="cakupan"
            value={cakupan}
            onValueChange={(value) => setCakupan(value as ReportScopeChoice)}
            options={[
              { value: "semua", label: "Semua toko" },
              { value: "wilayah", label: "Satu wilayah" },
              { value: "toko", label: "Satu toko" },
            ]}
          />
          {cakupan === "wilayah" && (
            <SelectField
              label="Wilayah"
              name="wilayah"
              value={wilayah ?? ""}
              onValueChange={setWilayah}
              options={regions.map((r) => ({ value: String(r.id), label: r.name }))}
            />
          )}
          {cakupan === "toko" && (
            <SelectField
              label="Toko"
              name="toko"
              value={toko ?? ""}
              onValueChange={setToko}
              options={stores.map((s) => ({ value: String(s.id), label: `${s.name} · ${s.regionName}` }))}
            />
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={searchId} className="font-medium">
              Penerima
            </label>
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-stroke bg-surface px-2.5 py-2 focus-within:border-brand">
              {chosen.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-md bg-page px-2 py-0.5 text-[13px] font-medium">
                  <input type="hidden" name="recipientIds" value={id} />
                  {byId.get(id)?.name}
                  <button
                    type="button"
                    aria-label={`Hapus ${byId.get(id)?.name}`}
                    className="rounded text-content-tertiary hover:text-content"
                    onClick={() => setPicked((ids) => ids.filter((x) => x !== id))}
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </span>
              ))}
              <Input
                id={searchId}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama atau email"
                className="h-7 min-w-[180px] flex-1 border-0 px-1 shadow-none focus-visible:ring-0"
              />
            </div>
            {suggestions.length > 0 ? (
              <ul className="max-h-56 overflow-y-auto rounded-lg border border-stroke" aria-label="Pengguna yang bisa dipilih">
                {suggestions.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-page"
                      onClick={() => {
                        setPicked((ids) => [...ids.filter((x) => eligibleIds.has(x)), c.id])
                        setQuery("")
                      }}
                    >
                      <span>
                        <span className="font-medium">{c.name}</span>{" "}
                        <span className="text-content-tertiary">{c.email}</span>
                      </span>
                      <span className="text-xs text-content-secondary">{c.roleLabel}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-content-tertiary">
                {eligible.length === 0 ? "Pilih wilayah atau toko dulu." : "Semua pengguna yang bisa menerima sudah dipilih."}
              </p>
            )}
            <p className="text-xs leading-4 text-content-tertiary">
              Hanya pengguna yang cakupannya mencakup laporan ini. Alamat email bebas tidak bisa dipakai.
            </p>
          </div>
          <FormMessage state={state} />
          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan…" : "Simpan jadwal"}
            </Button>
            <Link href="/laporan" className={buttonVariants({ variant: "outline" })}>
              Batal
            </Link>
          </div>
        </form>
      </Panel>
      <Panel title="Ringkasan jadwal">
        <dl className="flex flex-col">
          {[
            ["Data", cadenceInfo.data],
            ["Dikirim", `${cadenceInfo.due}, saat admin menjalankan laporan jatuh tempo`],
            ["Jatuh tempo berikutnya", nextDue[cadence]],
            ["Format", "PDF lewat email"],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-stroke py-3 last:border-b-0">
              <dt className="text-content-secondary">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  )
}
