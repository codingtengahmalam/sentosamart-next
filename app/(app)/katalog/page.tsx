import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/widgets/page-header"
import { LoadingState } from "@/components/widgets/states"
import { listCatalogProducts } from "@/lib/monitoring/catalog"
import { appContext } from "@/lib/server/context"
import { requireUser } from "@/lib/server/session"

import { CatalogTable } from "./catalog-table"

export const metadata: Metadata = { title: "Katalog produk · Sentosa Mart" }

async function CatalogContent() {
  const actor = await requireUser()
  const products = await listCatalogProducts(appContext(), actor)
  return (
    <>
      <PageHeader title="Katalog produk" description="Produk yang dijual di semua toko" />
      <CatalogTable products={products} />
    </>
  )
}

export default function KatalogPage() {
  return (
    <Suspense fallback={<LoadingState cards={1} />}>
      <CatalogContent />
    </Suspense>
  )
}
