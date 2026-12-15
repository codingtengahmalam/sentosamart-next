import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { InlineBanner } from "@/components/widgets/inline-banner"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { LoadingState } from "@/components/widgets/states"
import { formatNumber, formatPercent } from "@/lib/format"
import { getAdminHome } from "@/lib/monitoring/stores-admin"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Beranda · Sentosa Mart" }

async function AdminHomeContent() {
  const actor = await requireRole("admin")
  const home = await getAdminHome(appContext(), actor)
  const { stores, regionsWithoutRegionalManager: unmanaged } = home

  return (
    <>
      <PageHeader title="Beranda" description="Kondisi toko dan wilayah" />
      <KpiGrid>
        <KpiCard
          label="Toko terhubung"
          value={stores.active === 0 ? "–" : formatPercent(stores.connectedShare, 0)}
          tone="brand"
          caption={`${formatNumber(stores.connected)} dari ${formatNumber(stores.active)} toko aktif`}
        />
        <KpiCard
          label="Toko baru"
          value={formatNumber(stores.notConnected)}
          caption="Belum pernah berhasil ditarik datanya"
        />
        <KpiCard
          label="Toko nonaktif"
          value={formatNumber(stores.deactivated)}
          caption="Tidak dihitung di persentase terhubung"
        />
      </KpiGrid>
      <Panel
        title="Wilayah tanpa regional manager"
        aside={
          <Link href="/pengguna" className="text-sm font-medium text-brand underline underline-offset-3">
            Atur pengguna
          </Link>
        }
      >
        {unmanaged.length === 0 ? (
          <InlineBanner tone="positive" title="Setiap wilayah punya regional manager" />
        ) : (
          <div className="flex flex-col gap-2">
            {unmanaged.map((region) => (
              <InlineBanner key={region.id} tone="warning" title={`${region.name} belum punya regional manager`}>
                Alert stok habis dan penjualan turun di wilayah ini tetap dicatat, tetapi tidak dikirim lewat email
                ke siapa pun. <Link href="/pengguna?baru=1">Tambah regional manager</Link>
              </InlineBanner>
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}

export default function BerandaPage() {
  return (
    <Suspense fallback={<LoadingState cards={3} />}>
      <AdminHomeContent />
    </Suspense>
  )
}
