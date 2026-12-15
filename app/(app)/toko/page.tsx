import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import type { StoreStatus } from "@/lib/monitoring/locations"
import { listRegionsForAdmin, listStoresForAdmin, type AdminStore } from "@/lib/monitoring/stores-admin"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

import { AddStorePanel, EditStorePanel, RegionsPanel } from "./panels"

export const metadata: Metadata = { title: "Toko dan wilayah · Sentosa Mart" }

const STATUS_PILL: Record<StoreStatus, { tone: "info" | "positive" | "neutral"; label: string }> = {
  not_connected: { tone: "info", label: "Toko baru" },
  connected: { tone: "positive", label: "Terhubung" },
  deactivated: { tone: "neutral", label: "Nonaktif" },
}

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined
}

async function StoresContent({ searchParams }: { searchParams: PageProps<"/toko">["searchParams"] }) {
  const actor = await requireRole("admin")
  const params = await searchParams
  const ctx = appContext()
  const [stores, regions] = await Promise.all([listStoresForAdmin(ctx, actor), listRegionsForAdmin(ctx, actor)])

  const storeParam = param(params.toko)
  const selected = storeParam ? stores.find((s) => String(s.id) === storeParam) : undefined
  if (storeParam && !selected) notFound()
  const regionParam = param(params.wilayah)
  const renaming = regionParam ? regions.find((r) => String(r.id) === regionParam) : undefined
  if (regionParam && !renaming) notFound()

  const regionOptions = regions.map((r) => ({ value: String(r.id), label: r.name }))

  return (
    <>
      <PageHeader
        title="Toko dan wilayah"
        description="Toko, alamat sistem toko, dan wilayahnya"
        actions={
          <Link href="/toko?baru=toko" className={buttonVariants({ variant: "secondary" })}>
            + Tambah toko
          </Link>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
        <Panel title="Toko" aside={<span className="text-xs text-content-tertiary">{stores.length} toko</span>}>
          {stores.length === 0 ? (
            <EmptyState title="Belum ada toko" description="Tambah toko pertama lewat tombol di kanan atas." />
          ) : (
            <DataTable<AdminStore>
              rows={stores}
              rowKey={(s) => String(s.id)}
              rowHref={(s) => `/toko?toko=${s.id}`}
              rowLabel={(s) => `Atur ${s.name}`}
              selectedKey={selected ? String(selected.id) : undefined}
              minWidth={760}
              columns={[
                {
                  key: "name",
                  header: "Toko",
                  rowHeader: true,
                  cell: (s) => <CellTitle title={s.name} meta={s.code} />,
                },
                { key: "region", header: "Wilayah", cell: (s) => s.regionName },
                {
                  key: "status",
                  header: "Status",
                  cell: (s) => <StatusPill tone={STATUS_PILL[s.status].tone}>{STATUS_PILL[s.status].label}</StatusPill>,
                },
                {
                  key: "url",
                  header: "Sistem toko",
                  cell: (s) => (
                    <span className="block max-w-[240px] truncate text-content-secondary" title={s.storeSystemUrl}>
                      {s.storeSystemUrl}
                    </span>
                  ),
                },
                {
                  key: "edit",
                  header: <span className="sr-only">Aksi</span>,
                  cell: () => <span className="font-medium text-brand underline underline-offset-3">Atur</span>,
                },
              ]}
            />
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          {selected ? (
            <EditStorePanel
              key={selected.id}
              store={{
                id: selected.id,
                code: selected.code,
                name: selected.name,
                regionId: selected.regionId,
                regionName: selected.regionName,
                status: selected.status,
                statusLabel: STATUS_PILL[selected.status].label,
                statusTone: STATUS_PILL[selected.status].tone,
                storeSystemUrl: selected.storeSystemUrl,
                canChangeRegion: selected.canChangeRegion,
              }}
              regions={regionOptions}
              initialNotice={params.disimpan === "1" ? { notice: "Toko ditambahkan sebagai toko baru." } : undefined}
            />
          ) : params.baru === "toko" || stores.length === 0 ? (
            <AddStorePanel regions={regionOptions} />
          ) : null}
          <RegionsPanel regions={regions} renaming={renaming} />
        </div>
      </div>
    </>
  )
}

export default function TokoPage(props: PageProps<"/toko">) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <StoresContent searchParams={props.searchParams} />
    </Suspense>
  )
}
