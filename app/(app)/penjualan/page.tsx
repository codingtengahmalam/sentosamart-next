import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense, type ReactNode } from "react"

import { IncompletePill } from "@/components/dashboard/data-panels"
import { PeriodSelect } from "@/components/sales/period-select"
import { ChartLegend } from "@/components/widgets/chart-legend"
import { CellLink, CellTitle, DataTable, type Column } from "@/components/widgets/data-table"
import { DeltaText } from "@/components/widgets/delta-text"
import { DrillBreadcrumb } from "@/components/widgets/drill-breadcrumb"
import { GroupedBarCaptions, GroupedBarChart } from "@/components/widgets/grouped-bar-chart"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { businessDayOf } from "@/lib/business-day"
import { formatDateLong, formatNumber, formatPercent, formatRupiah, formatRupiahShort, formatTimeWib, weekdayName } from "@/lib/format"
import type { ActingUser } from "@/lib/monitoring/context"
import { NotFoundError } from "@/lib/monitoring/errors"
import { lateStores } from "@/lib/monitoring/late"
import {
  firstSalesDay,
  salesByProduct,
  salesByRegion,
  salesByStore,
  salesSummary,
  type ProductSalesRow,
  type RegionSalesRow,
  type SalesFilter,
  type SalesPeriod,
  type SalesRow,
  type StoreSalesRow,
} from "@/lib/monitoring/sales"
import { requireVisibleRegion, requireVisibleStore } from "@/lib/monitoring/scope"
import { hrefWith, parseSalesPeriod, PERIOD_LABELS } from "@/lib/sales-period"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Penjualan · Sentosa Mart" }

const PERIODS = ["hari-ini", "7-hari", "30-hari", "bulan-ini", "pilih"] as const

/** Where the drill-down stands: all Regions, one Region's Stores, or one Store's products. */
type Level =
  | { kind: "regions" }
  | { kind: "stores"; region: { id: number; name: string } }
  | { kind: "products"; region: { id: number; name: string }; store: { id: number; name: string } }

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined)

/**
 * `?wilayah=` and `?toko=` resolved against the user's scope, which also sets
 * the starting level: a Regional Manager starts at their Region's Stores, a
 * Store Manager at their Store's products. Anything outside it is not found.
 */
async function resolveLevel(user: ActingUser, params: Record<string, string | string[] | undefined>): Promise<Level> {
  const ctx = appContext()
  const scope = user.scope
  const storeParam = one(params.toko)
  const regionParam = one(params.wilayah)
  const storeId = storeParam !== undefined ? Number(storeParam) : scope.kind === "store" ? scope.storeId : undefined
  const regionId = regionParam !== undefined ? Number(regionParam) : scope.kind === "region" ? scope.regionId : undefined
  try {
    // A Store Manager may not ask for a whole Region.
    const region = regionParam !== undefined ? await requireVisibleRegion(ctx, user, Number(regionParam)) : undefined
    if (storeId !== undefined) {
      const store = await requireVisibleStore(ctx, user, storeId)
      if (store.status === "deactivated" || (region && region.id !== store.regionId)) throw new NotFoundError()
      return { kind: "products", region: { id: store.regionId, name: store.regionName }, store }
    }
    if (regionId !== undefined) return { kind: "stores", region: region ?? (await requireVisibleRegion(ctx, user, regionId)) }
    return { kind: "regions" }
  } catch (error) {
    if (error instanceof NotFoundError) notFound()
    throw error
  }
}

function crumbs(user: ActingUser, level: Level, period: SalesPeriod) {
  const steps: { label: string; href?: string }[] = []
  if (user.scope.kind === "all") steps.push({ label: "Semua wilayah", href: hrefWith("/penjualan", period) })
  if (level.kind !== "regions" && user.scope.kind !== "store") {
    steps.push({ label: level.region.name, href: hrefWith("/penjualan", period, { wilayah: level.region.id }) })
  }
  if (level.kind === "products") steps.push({ label: level.store.name })
  return steps
}

const vsHeader = (filter: SalesFilter) => (filter.period.choice === "hari-ini" ? "vs rata-rata" : "vs sebelumnya")

function change(row: SalesRow): ReactNode {
  return row.change === null ? <span className="text-content-tertiary">–</span> : <DeltaText change={row.change} />
}

function memberShare(row: SalesRow): ReactNode {
  return row.memberShare === null ? <span className="text-content-tertiary">–</span> : formatPercent(row.memberShare)
}

function DrillTable({ user, level, period, filter }: { user: ActingUser; level: Level; period: SalesPeriod; filter: SalesFilter }) {
  return (
    <Panel
      title="Drill-down penjualan"
      aside={level.kind !== "products" && <span className="text-xs text-content-tertiary">Klik baris untuk masuk satu level</span>}
    >
      <div className="flex flex-col gap-3">
        <DrillBreadcrumb steps={crumbs(user, level, period)} />
        {level.kind === "regions" && <RegionTable user={user} period={period} filter={filter} />}
        {level.kind === "stores" && <StoreTable user={user} period={period} filter={filter} />}
        {level.kind === "products" && <ProductTable user={user} filter={filter} />}
      </div>
    </Panel>
  )
}

async function RegionTable({ user, period, filter }: { user: ActingUser; period: SalesPeriod; filter: SalesFilter }) {
  const ctx = appContext()
  const rows = await salesByRegion(ctx, user, filter)
  const columns: Column<RegionSalesRow>[] = [
    { key: "name", header: "Wilayah", rowHeader: true, cell: (r) => <strong>{r.name}</strong> },
    { key: "stores", header: "Toko", align: "right", cell: (r) => formatNumber(r.storeCount) },
    { key: "sales", header: "Penjualan", align: "right", cell: (r) => formatRupiahShort(r.netSales) },
    { key: "change", header: vsHeader(filter), align: "right", cell: change },
    { key: "member", header: "Porsi member", align: "right", cell: memberShare },
    { key: "go", header: <span className="sr-only">Buka</span>, cell: () => <CellLink>Lihat toko</CellLink> },
  ]
  return (
    <DataTable<RegionSalesRow>
      framed={false}
      rows={rows}
      rowKey={(r) => String(r.id)}
      rowHref={(r) => hrefWith("/penjualan", period, { wilayah: r.id })}
      rowLabel={(r) => `Lihat toko di ${r.name}`}
      columns={columns}
      minWidth={640}
      empty={<EmptyState title="Belum ada wilayah" />}
    />
  )
}

async function StoreTable({ user, period, filter }: { user: ActingUser; period: SalesPeriod; filter: SalesFilter }) {
  const ctx = appContext()
  const rows = await salesByStore(ctx, user, filter)
  const columns: Column<StoreSalesRow>[] = [
    { key: "name", header: "Toko", rowHeader: true, cell: (s) => <CellTitle title={s.name} meta={s.code} /> },
    {
      key: "sales",
      header: "Penjualan",
      align: "right",
      cell: (s) => (s.status === "not_connected" ? <StatusPill tone="info">Toko baru</StatusPill> : formatRupiahShort(s.netSales)),
    },
    { key: "tx", header: "Transaksi", align: "right", cell: (s) => formatNumber(s.transactions) },
    { key: "change", header: vsHeader(filter), align: "right", cell: change },
    { key: "member", header: "Porsi member", align: "right", cell: memberShare },
    { key: "go", header: <span className="sr-only">Buka</span>, cell: () => <CellLink>Lihat produk</CellLink> },
  ]
  return (
    <DataTable<StoreSalesRow>
      framed={false}
      rows={rows}
      rowKey={(s) => String(s.id)}
      rowHref={(s) => hrefWith("/penjualan", period, { toko: s.id })}
      rowLabel={(s) => `Lihat produk di ${s.name}`}
      columns={columns}
      minWidth={640}
      empty={<EmptyState title="Belum ada toko di wilayah ini" />}
    />
  )
}

async function ProductTable({ user, filter }: { user: ActingUser; filter: SalesFilter }) {
  const ctx = appContext()
  const rows = await salesByProduct(ctx, user, filter)
  const columns: Column<ProductSalesRow>[] = [
    { key: "name", header: "Produk", rowHeader: true, cell: (p) => <CellTitle title={p.name} meta={p.code} /> },
    { key: "category", header: "Kategori", cell: (p) => p.category },
    { key: "qty", header: "Qty", align: "right", cell: (p) => formatNumber(p.quantity) },
    { key: "sales", header: "Penjualan", align: "right", cell: (p) => formatRupiah(p.netSales) },
    { key: "change", header: vsHeader(filter), align: "right", cell: change },
    { key: "member", header: "Porsi member", align: "right", cell: memberShare },
  ]
  return (
    <DataTable<ProductSalesRow>
      framed={false}
      rows={rows}
      rowKey={(p) => String(p.id)}
      columns={columns}
      minWidth={720}
      count={rows.length > 0 ? { total: rows.length, noun: "produk" } : undefined}
      empty={<EmptyState title="Belum ada penjualan" description="Tidak ada produk terjual pada periode ini." />}
    />
  )
}

/** "Bandingkan wilayah": each Region (or each Store of one Region) against its baseline. */
function ComparePanel({
  title,
  rows,
  isToday,
  weekday,
}: {
  title: string
  rows: (SalesRow & { id: number; name: string })[]
  isToday: boolean
  weekday: string
}) {
  const shown = rows.slice(0, 8)
  const hasBaseline = shown.some((r) => r.baselineNetSales !== null)
  return (
    <Panel
      title={title}
      aside={
        <ChartLegend
          items={[
            { swatch: "brand", label: isToday ? "Hari ini" : "Periode ini" },
            ...(hasBaseline
              ? [{ swatch: "track" as const, label: isToday ? `Rata-rata ${weekday}, 4 minggu` : "Periode sebelumnya" }]
              : []),
          ]}
        />
      }
    >
      <GroupedBarChart
        data={shown.map((r) => ({ label: r.name, value: r.netSales, comparison: r.baselineNetSales ?? undefined }))}
      />
      <GroupedBarCaptions
        items={shown.map((r) => ({
          label: r.name,
          tone: r.change !== null && r.change < 0 ? "negative" : undefined,
          detail: (
            <>
              {formatRupiahShort(r.netSales)}
              {r.change !== null && (
                <>
                  , <DeltaText change={r.change} />
                </>
              )}
            </>
          ),
        }))}
      />
    </Panel>
  )
}

async function SalesContent({ searchParams }: { searchParams: PageProps<"/penjualan">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const params = await searchParams
  const level = await resolveLevel(user, params)
  await connection()
  const now = new Date()
  const ctx = appContext()

  const period = parseSalesPeriod(params, PERIODS)
  const filter: SalesFilter = {
    period,
    now,
    regionId: level.kind === "stores" ? level.region.id : undefined,
    storeId: level.kind === "products" ? level.store.id : undefined,
  }
  const scopeFilter: SalesFilter = { period, now, regionId: level.kind === "stores" ? level.region.id : undefined }
  const [summary, firstDay, compared, late] = await Promise.all([
    salesSummary(ctx, user, filter),
    firstSalesDay(ctx, user),
    level.kind === "regions"
      ? salesByRegion(ctx, user, scopeFilter)
      : level.kind === "stores"
        ? salesByStore(ctx, user, scopeFilter)
        : Promise.resolve(null),
    lateStores(ctx, user, { regionId: filter.regionId, storeId: filter.storeId }),
  ])
  const incomplete = late.size > 0 && period.choice !== "pilih"
  const { figures, comparison } = summary
  const isToday = period.choice === "hari-ini"
  const weekday = weekdayName(now)
  const context = comparison ? `dari ${comparison.label}` : undefined
  const today = businessDayOf(now)

  return (
    <>
      <PageHeader
        title="Penjualan"
        description={
          isToday
            ? `${formatDateLong(now)} · data sampai ${formatTimeWib(summary.period.end)}`
            : `${formatDateLong(summary.period.start)} – ${formatDateLong(new Date(summary.period.end.getTime() - 1))}`
        }
        actions={
          <PeriodSelect
            value={period.choice}
            range={period.choice === "pilih" ? { from: summary.period.from, to: summary.period.to } : undefined}
            options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))}
            min={firstDay ?? today}
            max={today}
          />
        }
      />
      {summary.connectedStoreCount === 0 ? (
        <Panel>
          <EmptyState
            title="Belum ada data penjualan"
            description="Toko yang dipilih belum pernah ditarik datanya. Data muncul setelah tarikan pertama."
          />
        </Panel>
      ) : (
        <>
          <KpiGrid min={210}>
            <KpiCard
              label="Total penjualan"
              value={
                incomplete ? (
                  <span className="flex flex-wrap items-baseline gap-2">
                    {formatRupiahShort(figures.netSales)}
                    <IncompletePill />
                  </span>
                ) : (
                  formatRupiahShort(figures.netSales)
                )
              }
              caption={comparison?.netSales != null && <DeltaText change={comparison.netSales} context={context} />}
            />
            <KpiCard
              label="Jumlah transaksi"
              value={formatNumber(figures.transactions)}
              caption={comparison?.transactions != null && <DeltaText change={comparison.transactions} context={context} />}
            />
            <KpiCard
              label="Rata-rata per transaksi"
              value={figures.averagePerTransaction === null ? "–" : formatRupiah(Math.round(figures.averagePerTransaction))}
              caption={
                <span className="text-content-secondary">
                  Member {figures.memberAveragePerTransaction === null ? "–" : formatRupiah(Math.round(figures.memberAveragePerTransaction))},
                  non-member{" "}
                  {figures.nonMemberAveragePerTransaction === null
                    ? "–"
                    : formatRupiah(Math.round(figures.nonMemberAveragePerTransaction))}
                </span>
              }
            />
            <KpiCard
              label="Toko dengan data lengkap"
              value={`${formatNumber(summary.connectedStoreCount - late.size)} / ${formatNumber(summary.storeCount)}`}
              caption={
                late.size > 0 ? (
                  <span className="text-warning">
                    {late.size} toko telat
                    {user.scope.kind === "all" && (
                      <>
                        ,{" "}
                        <Link href="/status-data" className="font-semibold underline underline-offset-3">
                          lihat
                        </Link>
                      </>
                    )}
                  </span>
                ) : summary.storeCount > summary.connectedStoreCount ? (
                  <span className="text-content-secondary">
                    {summary.storeCount - summary.connectedStoreCount} toko baru belum ada data
                  </span>
                ) : (
                  <span className="text-content-secondary">Semua toko sudah mengirim data</span>
                )
              }
            />
          </KpiGrid>
          {compared && compared.length > 1 && (
            <ComparePanel
              title={level.kind === "regions" ? "Bandingkan wilayah" : `Bandingkan toko di ${level.kind === "stores" ? level.region.name : ""}`}
              rows={compared.filter((r) => !("status" in r) || r.status === "connected")}
              isToday={isToday}
              weekday={weekday}
            />
          )}
          <DrillTable user={user} level={level} period={period} filter={filter} />
        </>
      )}
    </>
  )
}

export default function PenjualanPage(props: PageProps<"/penjualan">) {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <SalesContent searchParams={props.searchParams} />
    </Suspense>
  )
}
