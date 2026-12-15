"use client"

import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ConfirmDialog } from "@/components/widgets/confirm-dialog"
import { DateRangeInputs, type DayRange } from "@/components/widgets/date-range-inputs"
import { FilterChips } from "@/components/widgets/filter-chips"
import { RadioCards } from "@/components/widgets/radio-cards"
import { SegmentedControl } from "@/components/widgets/segmented-control"
import { SelectField } from "@/components/widgets/select-field"

const REGION_OPTIONS = [
  { value: "all", label: "Semua wilayah" },
  { value: "jabodetabek", label: "Jabodetabek" },
  { value: "jawa-timur", label: "Jawa Timur" },
]

export function PeriodDemo() {
  const [period, setPeriod] = useState("today")
  const [cadence, setCadence] = useState("daily")
  return (
    <div className="flex flex-wrap items-center gap-4">
      <SegmentedControl
        label="Periode"
        value={period}
        onValueChange={setPeriod}
        options={[
          { value: "today", label: "Hari ini" },
          { value: "7d", label: "7 hari" },
          { value: "30d", label: "30 hari" },
        ]}
      />
      <SegmentedControl
        label="Frekuensi"
        value={cadence}
        onValueChange={setCadence}
        options={[
          { value: "daily", label: "Harian" },
          { value: "weekly", label: "Mingguan" },
          { value: "monthly", label: "Bulanan" },
        ]}
      />
    </div>
  )
}

export function ChipsDemo() {
  const [type, setType] = useState("all")
  const [small, setSmall] = useState("late")
  const options = [
    { value: "all", label: "Semua" },
    { value: "stockout", label: "Stok habis" },
    { value: "drop", label: "Penjualan turun" },
    { value: "late", label: "Data telat" },
  ]
  return (
    <div className="flex flex-col gap-3">
      <FilterChips label="Jenis alert" options={options} value={type} onValueChange={setType} />
      <FilterChips
        label="Jenis alert (kecil)"
        size="sm"
        options={options}
        value={small}
        onValueChange={setSmall}
      />
    </div>
  )
}

export function SelectDemo() {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <SelectField inline label="Wilayah" options={REGION_OPTIONS} defaultValue="all" />
      <SelectField
        inline
        label="Toko"
        options={[
          { value: "all", label: "Semua toko" },
          { value: "DR01", label: "SM Darmo" },
        ]}
        defaultValue="all"
      />
      <SelectField
        label="Peran"
        className="w-64"
        triggerClassName="w-full"
        options={[
          { value: "bi_lead", label: "BI lead" },
          { value: "regional_manager", label: "Regional manager" },
          { value: "store_manager", label: "Store manager" },
        ]}
        defaultValue="regional_manager"
      />
    </div>
  )
}

export function RadioDemo() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <RadioCards
        label="Cakupan"
        defaultValue="all"
        options={[
          { value: "all", label: "Semua toko" },
          { value: "region", label: "Satu wilayah" },
          { value: "store", label: "Satu toko" },
        ]}
      />
      <RadioCards
        variant="plain"
        label="Cakupan"
        defaultValue="region"
        options={[
          { value: "all", label: "Semua toko" },
          { value: "region", label: "Satu wilayah" },
          { value: "store", label: "Satu toko" },
        ]}
      />
    </div>
  )
}

export function DateRangeDemo() {
  const [range, setRange] = useState<DayRange>({ from: "2026-12-01", to: "2026-12-12" })
  return (
    <div className="max-w-[420px]">
      <DateRangeInputs value={range} onValueChange={setRange} min="2026-09-14" max="2026-12-12" />
    </div>
  )
}

export function SwitchDemo() {
  return (
    <div className="flex items-center gap-6">
      <label className="flex items-center gap-2.5 font-medium">
        <Switch defaultChecked /> Aktif
      </label>
      <label className="flex items-center gap-2.5 font-medium">
        <Switch /> Nonaktif
      </label>
    </div>
  )
}

export function ToastDemo() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => toast.success("Toko SM Darmo disimpan")}>
        Toast berhasil
      </Button>
      <Button variant="outline" onClick={() => toast.error("Tarikan SM Gianyar gagal")}>
        Toast gagal
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.info("Tarikan penjualan dimulai untuk 9 toko")}
      >
        Toast info
      </Button>
    </div>
  )
}

export function ConfirmDemo() {
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        trigger={<Button variant="destructive-outline">Cabut akses</Button>}
        title="Cabut akses Bambang Setiawan?"
        description="Bambang tidak bisa masuk lagi sampai aksesnya dipulihkan admin."
        confirmLabel="Cabut akses"
        destructive
        onConfirm={() => toast.success("Akses Bambang Setiawan dicabut")}
      />
      <ConfirmDialog
        trigger={<Button variant="outline">Jalankan tarikan</Button>}
        title="Tarik penjualan semua toko?"
        description="Waktu acuan Sabtu, 12 Desember 2026, 23.45 WIB."
        confirmLabel="Tarik sekarang"
        onConfirm={() => toast.info("Tarikan dimulai")}
      />
    </div>
  )
}
