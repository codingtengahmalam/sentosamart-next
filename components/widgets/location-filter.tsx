"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { SelectField } from "@/components/widgets/select-field"

export type FilterStore = { id: number; name: string; regionId: number }
export type FilterRegion = { id: number; name: string }

const ALL = "semua"

/**
 * "Wilayah [Semua wilayah] Toko [Semua toko]" in a page header. Updates
 * `?wilayah=` and `?toko=`; a Region picker is shown only when the user sees
 * more than one Region. Other query parameters are kept.
 */
export function LocationFilter({
  regions,
  stores,
  regionId,
  storeId,
}: {
  regions: FilterRegion[]
  stores: FilterStore[]
  regionId?: number
  storeId?: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function go(next: { wilayah?: string; toko?: string }) {
    const query = new URLSearchParams(searchParams.toString())
    query.delete("wilayah")
    query.delete("toko")
    if (next.wilayah && next.wilayah !== ALL) query.set("wilayah", next.wilayah)
    if (next.toko && next.toko !== ALL) query.set("toko", next.toko)
    const text = query.toString()
    router.push(text ? `${pathname}?${text}` : pathname)
  }

  const shownStores = regionId ? stores.filter((s) => s.regionId === regionId) : stores
  return (
    <div className="flex flex-wrap items-center gap-3">
      {regions.length > 1 && (
        <SelectField
          inline
          label="Wilayah"
          value={regionId ? String(regionId) : ALL}
          onValueChange={(v) => go({ wilayah: v })}
          triggerClassName="w-48"
          options={[{ value: ALL, label: "Semua wilayah" }, ...regions.map((r) => ({ value: String(r.id), label: r.name }))]}
        />
      )}
      {shownStores.length > 1 && (
        <SelectField
          inline
          label="Toko"
          value={storeId ? String(storeId) : ALL}
          onValueChange={(v) => go({ wilayah: regionId ? String(regionId) : undefined, toko: v })}
          triggerClassName="w-52"
          options={[{ value: ALL, label: "Semua toko" }, ...shownStores.map((s) => ({ value: String(s.id), label: s.name }))]}
        />
      )}
    </div>
  )
}
