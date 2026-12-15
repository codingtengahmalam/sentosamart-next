import type { Metadata } from "next"
import { Suspense } from "react"

import { EmptyState } from "@/components/widgets/states"
import { PageHeader } from "@/components/widgets/page-header"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Ringkasan · Sentosa Mart" }

async function Content() {
  await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  return (
    <>
      <PageHeader title="Ringkasan" />
      <EmptyState
        title="Belum ada data penjualan"
        description="Angka muncul setelah Admin menarik data dari sistem toko."
      />
    </>
  )
}

export default function RingkasanPage() {
  return (
    <Suspense>
      <Content />
    </Suspense>
  )
}
