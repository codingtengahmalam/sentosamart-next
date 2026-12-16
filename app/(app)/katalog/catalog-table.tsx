"use client"

import { useDeferredValue, useState } from "react"

import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { FilterChips } from "@/components/widgets/filter-chips"
import { Panel } from "@/components/widgets/panel"
import { SearchInput } from "@/components/widgets/search-input"
import { NoResultsState } from "@/components/widgets/states"
import type { CatalogProduct } from "@/lib/monitoring/catalog"

const ALL = "semua"

/** The catalog with a category filter and a name or code search, all in the browser. */
export function CatalogTable({ products }: { products: CatalogProduct[] }) {
  const [category, setCategory] = useState(ALL)
  const [query, setQuery] = useState("")
  const search = useDeferredValue(query.trim().toLowerCase())

  const categories = [...new Set(products.map((p) => p.category))]
  const shown = products.filter(
    (p) =>
      (category === ALL || p.category === category) &&
      (!search || p.name.toLowerCase().includes(search) || p.code.toLowerCase().includes(search)),
  )

  return (
    <Panel>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FilterChips
          label="Kategori"
          value={category}
          onValueChange={setCategory}
          options={[{ value: ALL, label: "Semua" }, ...categories.map((c) => ({ value: c, label: c }))]}
        />
        <SearchInput
          aria-label="Cari produk"
          placeholder="Nama atau kode produk"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="lg:w-72"
        />
      </div>
      <DataTable<CatalogProduct>
        rows={shown}
        rowKey={(p) => String(p.id)}
        minWidth={520}
        count={{ shown: shown.length, total: products.length, noun: "produk" }}
        empty={<NoResultsState query={query} hint="Cari pakai nama atau kode lain" />}
        columns={[
          { key: "name", header: "Produk", rowHeader: true, cell: (p) => <CellTitle title={p.name} meta={p.code} /> },
          { key: "category", header: "Kategori", cell: (p) => p.category },
        ]}
      />
    </Panel>
  )
}
