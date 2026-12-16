"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"

import { DateRangeInputs, type DayRange } from "@/components/widgets/date-range-inputs"
import { SelectField } from "@/components/widgets/select-field"

type Choice = "hari-ini" | "7-hari" | "30-hari" | "bulan-ini" | "pilih"

/**
 * "Periode" select of Penjualan. Choosing a period updates the URL and keeps
 * the drill-down level; "Pilih tanggal" opens two date fields bounded by the
 * history we hold and applies once both are set.
 */
export function PeriodSelect({
  value,
  range,
  options,
  min,
  max,
}: {
  value: Choice
  range?: { from: string; to: string }
  options: { value: Choice; label: string }[]
  min?: string
  max: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [choice, setChoice] = useState<Choice>(value)
  const [days, setDays] = useState<DayRange>(range ?? {})

  function go(next: Record<string, string | undefined>) {
    const query = new URLSearchParams(searchParams.toString())
    for (const key of ["periode", "dari", "sampai"]) query.delete(key)
    for (const [key, v] of Object.entries(next)) if (v) query.set(key, v)
    const text = query.toString()
    router.push(text ? `${pathname}?${text}` : pathname)
  }

  function onChoice(next: string) {
    const picked = next as Choice
    setChoice(picked)
    if (picked === "pilih") {
      if (days.from && days.to) go({ periode: "pilih", dari: days.from, sampai: days.to })
      return
    }
    go({ periode: picked === "hari-ini" ? undefined : picked })
  }

  function onRange(next: DayRange) {
    setDays(next)
    if (next.from && next.to) go({ periode: "pilih", dari: next.from, sampai: next.to })
  }

  return (
    <div className="flex flex-wrap items-end gap-2.5">
      <SelectField inline label="Periode" value={choice} options={options} onValueChange={onChoice} triggerClassName="w-40" />
      {choice === "pilih" && <DateRangeInputs value={days} onValueChange={onRange} min={min} max={max} />}
    </div>
  )
}
