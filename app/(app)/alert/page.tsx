import { BellIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import {
  ALERT_KIND_LABEL,
  AlertKindPill,
  AlertRecipients,
  AlertStatusText,
  alertHeadline,
} from "@/components/alerts/alert-parts"
import { buttonVariants } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { ExportButton } from "@/components/widgets/export-button"
import { QueryChips } from "@/components/widgets/query-chips"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { formatMoment, formatNumber } from "@/lib/format"
import { listAlerts, type AlertRow } from "@/lib/monitoring/alert-history"
import type { AlertKind } from "@/lib/monitoring/alerts"
import type { ActingUser } from "@/lib/monitoring/context"
import { listVisibleStores } from "@/lib/monitoring/scope"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Alert · Sentosa Mart" }

const PAGE_SIZE = 50

const FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "stok-habis", label: "Stok habis" },
  { value: "penjualan-turun", label: "Penjualan turun" },
  { value: "data-telat", label: "Data telat" },
] as const
const FILTER_KIND: Record<string, AlertKind> = {
  "stok-habis": "stockout",
  "penjualan-turun": "sales_drop",
  "data-telat": "late_store",
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined)

/** "Jawa Timur" or the Store's name for a scoped user; null for all Stores. */
async function scopeName(user: ActingUser): Promise<string | null> {
  if (user.scope.kind === "all") return null
  const [store] = await listVisibleStores(appContext(), user)
  if (!store) return null
  return user.scope.kind === "region" ? store.regionName : store.name
}

function Rule({ title, children, to }: { title: string; children: React.ReactNode; to: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-stroke pb-4 last:border-b-0 last:pb-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-sm leading-5 text-content-secondary">{children}</p>
      <p className="text-sm leading-5 text-content-secondary">Ke: {to}</p>
    </div>
  )
}

/** The rules in plain words (spec #1, Alerts). */
function RulesPanel() {
  return (
    <Panel title="Aturan alert" className="xl:sticky xl:top-4">
      <div className="flex flex-col gap-4">
        <Rule title="Stok habis" to="regional manager wilayah toko">
          Stok produk yang biasa dijual sebuah toko menyentuh nol pada tarikan stok. Satu alert per kejadian, tidak dikirim
          ulang sampai stok terisi lagi.
        </Rule>
        <Rule title="Penjualan turun" to="regional manager wilayah toko">
          Mulai pukul 10.00 WIB, penjualan toko sampai jam itu 20% atau lebih di bawah rata-rata 4 hari yang sama terakhir
          (sampai jam yang sama, tanpa hari yang datanya telat, paling jauh 8 minggu). Paling banyak sekali per toko per hari;
          toko yang datanya telat dilewati.
        </Rule>
        <Rule title="Data toko telat" to="BI lead">
          Tarikan berhasil paling lama dari penjualan, stok dan member sebuah toko sudah lebih dari 2 jam. Satu alert per
          periode telat.
        </Rule>
        <p className="text-xs leading-4 text-content-secondary">
          Alert untuk wilayah tanpa regional manager tetap tercatat di sini, tanpa email. Penerima mengikuti peran pengguna.
        </p>
      </div>
    </Panel>
  )
}

function pageHref(filter: string, page: number) {
  const query = new URLSearchParams()
  if (filter !== "semua") query.set("jenis", filter)
  if (page > 1) query.set("halaman", String(page))
  const text = query.toString()
  return text ? `/alert?${text}` : "/alert"
}

async function AlertContent({ searchParams }: { searchParams: PageProps<"/alert">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const params = await searchParams
  await connection()
  const now = new Date()
  const filter = one(params.jenis) ?? "semua"
  const kind = FILTER_KIND[filter]
  const chosen = kind ? filter : "semua"
  const page = Math.max(1, Number.parseInt(one(params.halaman) ?? "1", 10) || 1)
  const [{ total, rows }, scope] = await Promise.all([
    listAlerts(appContext(), user, { kind, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    scopeName(user),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const first = (page - 1) * PAGE_SIZE + 1

  return (
    <>
      <PageHeader title="Alert" description="Dikirim via email" />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title={scope ? `Riwayat alert, ${scope}` : "Riwayat alert"}
          description={total > 0 ? `${formatNumber(total)} alert, terbaru di atas` : undefined}
          aside={<QueryChips label="Jenis alert" param="jenis" value={chosen} options={[...FILTERS]} />}
        >
          <DataTable<AlertRow>
            actions={
              total > 0 && (
                <ExportButton
                  table="alert"
                  title="Ekspor riwayat alert"
                  scope={`${scope ?? "Semua lokasi"}${kind ? ` · ${ALERT_KIND_LABEL[kind].toLowerCase()}` : ""}`}
                  params={{ jenis: kind ? chosen : undefined }}
                  rowCount={total}
                />
              )
            }
            rows={rows}
            rowKey={(a) => String(a.id)}
            minWidth={760}
            empty={
              <EmptyState
                icon={BellIcon}
                title={kind ? `Tidak ada alert ${ALERT_KIND_LABEL[kind].toLowerCase()}` : "Belum ada alert"}
                description={scope ?? "Semua toko"}
              />
            }
            columns={[
              {
                key: "time",
                header: "Waktu",
                cell: (a) => <span className="whitespace-nowrap">{formatMoment(a.raisedAt, now)}</span>,
              },
              { key: "kind", header: "Jenis", cell: (a) => <AlertKindPill kind={a.kind} /> },
              {
                key: "what",
                header: "Kejadian",
                rowHeader: true,
                cell: (a) => <CellTitle title={alertHeadline(a)} meta={`${a.storeName}, ${a.regionName}`} />,
              },
              { key: "to", header: "Email ke", cell: (a) => <AlertRecipients alert={a} /> },
              { key: "status", header: "Status", cell: (a) => <AlertStatusText status={a.status} /> },
            ]}
          />
          {pages > 1 && (
            <nav aria-label="Halaman" className="flex items-center justify-between gap-3 text-sm">
              <span className="text-content-secondary">
                {formatNumber(first)}–{formatNumber(first + rows.length - 1)} dari {formatNumber(total)}
              </span>
              <span className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(chosen, page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Sebelumnya
                  </Link>
                )}
                {page < pages && (
                  <Link href={pageHref(chosen, page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Berikutnya
                  </Link>
                )}
              </span>
            </nav>
          )}
        </Panel>
        <RulesPanel />
      </div>
    </>
  )
}

export default function AlertPage(props: PageProps<"/alert">) {
  return (
    <Suspense fallback={<LoadingState />}>
      <AlertContent searchParams={props.searchParams} />
    </Suspense>
  )
}
