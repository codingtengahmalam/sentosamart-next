import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense, type ReactNode } from "react"

import { ExpiringTable, OutOfStockTable } from "@/components/stock/stock-tables"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { LocationFilter } from "@/components/widgets/location-filter"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { ExportButton } from "@/components/widgets/export-button"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { UnderlineTabs } from "@/components/widgets/underline-tabs"
import {
  formatBusinessDay,
  formatMoment,
  formatMonth,
  formatMonthShort,
  formatNumber,
  weekdayName,
} from "@/lib/format"
import { placeLabel } from "@/lib/exports/labels"
import { liveStoresIn } from "@/lib/monitoring/scope"
import {
  listExpiringSoon,
  listOutOfStock,
  stockLevels,
  stockOverview,
  stockoutsPerMonth,
  type StockLevelRow,
  type StockOverview,
  type StockoutsPerMonth,
} from "@/lib/monitoring/stock"
import { appContext } from "@/lib/server/context"
import { locationParams, orNotFound } from "@/lib/server/location-params"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Stok · Sentosa Mart" }

const TABS = ["habis", "kedaluwarsa", "per-bulan", "level"] as const

type ExportOptions = { params: { wilayah?: number; toko?: number }; place: string }

/** A table with its "Ekspor Excel/CSV" button above it. */
function Exportable({
  table,
  title,
  options,
  children,
}: {
  table: string
  title: string
  options: ExportOptions
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <ExportButton table={table} title={title} scope={options.place} params={options.params} />
      </div>
      {children}
    </div>
  )
}

function Kpis({ overview, now }: { overview: StockOverview; now: Date }) {
  const notPulled = overview.storeCount - overview.pulledStoreCount
  const stale = overview.pulledStoreCount - overview.currentStoreCount
  return (
    <KpiGrid min={210}>
      <KpiCard
        label="Toko dengan stok terbaru"
        value={`${formatNumber(overview.currentStoreCount)} / ${formatNumber(overview.storeCount)}`}
        caption={
          stale > 0 && overview.oldestStaleStockPullAt ? (
            <span className="text-warning">
              {stale} toko belum diperbarui sejak {formatMoment(overview.oldestStaleStockPullAt, now)}
            </span>
          ) : notPulled > 0 ? (
            <span className="text-content-secondary">{notPulled} toko belum pernah ditarik stoknya</span>
          ) : (
            <span className="text-content-secondary">Semua toko sudah diperbarui</span>
          )
        }
      />
      <KpiCard
        label="Produk habis sekarang"
        value={formatNumber(overview.outOfStock.products)}
        tone={overview.outOfStock.products > 0 ? "negative" : undefined}
        caption={<span className="text-content-secondary">di {formatNumber(overview.outOfStock.stores)} toko</span>}
      />
      <KpiCard
        label="Kedaluwarsa dalam 7 hari"
        value={`${formatNumber(overview.expiringSoon.batches)} batch`}
        tone={overview.expiringSoon.batches > 0 ? "warning" : undefined}
        caption={
          <span className="text-content-secondary">
            {formatNumber(overview.expiringSoon.units)} unit di {formatNumber(overview.expiringSoon.stores)} toko
          </span>
        }
      />
      <KpiCard
        label={`Kejadian stockout ${formatMonth(overview.stockouts.month).split(" ")[0]}`}
        value={formatNumber(overview.stockouts.count)}
        caption={
          <span className="text-content-secondary">Bulan lalu {formatNumber(overview.stockouts.previousMonthCount)}</span>
        }
      />
    </KpiGrid>
  )
}

function PerMonthTables({ data, exportOptions }: { data: StockoutsPerMonth; exportOptions: ExportOptions }) {
  const monthColumns = data.months.map((month, i) => ({
    key: month,
    header: formatMonthShort(month),
    align: "right" as const,
    cell: (row: { counts: number[] }) => formatNumber(row.counts[i]),
  }))
  const total = {
    key: "total",
    header: "Total",
    align: "right" as const,
    cell: (row: { total: number }) => <strong>{formatNumber(row.total)}</strong>,
  }
  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-content-tertiary">
        Dihitung di bulan stockout dimulai, {formatMonth(data.months[0])} sampai {formatMonth(data.months.at(-1)!)}.
      </p>
      {data.regions.length > 1 && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Per wilayah</h3>
            <ExportButton
              table="stockout-per-bulan-wilayah"
              title="Ekspor stockout per bulan per wilayah"
              scope={exportOptions.place}
              params={exportOptions.params}
            />
          </div>
          <DataTable<StockoutsPerMonth["regions"][number]>
            rows={data.regions}
            rowKey={(r) => String(r.id)}
            minWidth={420}
            columns={[{ key: "name", header: "Wilayah", rowHeader: true, cell: (r) => r.name }, ...monthColumns, total]}
          />
        </section>
      )}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Per toko</h3>
          <ExportButton
            table="stockout-per-bulan-toko"
            title="Ekspor stockout per bulan per toko"
            scope={exportOptions.place}
            params={exportOptions.params}
          />
        </div>
        <DataTable<StockoutsPerMonth["stores"][number]>
          rows={data.stores}
          rowKey={(s) => String(s.id)}
          minWidth={480}
          columns={[
            { key: "name", header: "Toko", rowHeader: true, cell: (s) => <CellTitle title={s.name} meta={s.regionName} /> },
            ...monthColumns,
            total,
          ]}
        />
      </section>
    </div>
  )
}

async function LevelTable({ storeId, now, hint }: { storeId: number; now: Date; hint: boolean }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const levels = await orNotFound(stockLevels(appContext(), user, storeId))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-content-secondary">
          <strong className="text-content">{levels.store.name}</strong> ·{" "}
          {levels.lastStockPullAt
            ? `tarikan stok terakhir ${formatMoment(levels.lastStockPullAt, now)} WIB`
            : "belum pernah ditarik stoknya"}
          {hint && <span className="text-content-tertiary"> · pilih toko di atas untuk melihat toko lain</span>}
        </p>
        <ExportButton
          table="level-stok"
          title="Ekspor level stok"
          scope={levels.store.name}
          params={{ toko: levels.store.id }}
        />
      </div>
      <DataTable<StockLevelRow>
        rows={levels.rows}
        rowKey={(r) => String(r.productId)}
        minWidth={680}
        count={levels.rows.length > 0 ? { total: levels.rows.length, noun: "produk" } : undefined}
        empty={<EmptyState title="Belum ada data stok" description="Level stok muncul setelah tarikan stok pertama toko ini." />}
        columns={[
          { key: "product", header: "Produk", rowHeader: true, cell: (r) => <CellTitle title={r.productName} meta={r.productCode} /> },
          { key: "category", header: "Kategori", cell: (r) => r.category },
          { key: "qty", header: "Stok", align: "right", cell: (r) => formatNumber(r.quantity) },
          { key: "batches", header: "Batch", align: "right", cell: (r) => formatNumber(r.batchCount) },
          {
            key: "expiry",
            header: "Kedaluwarsa terdekat",
            cell: (r) => (r.nearestExpiry ? formatBusinessDay(r.nearestExpiry) : <span className="text-content-tertiary">–</span>),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => (r.outOfStock ? <StatusPill tone="negative">Stok habis</StatusPill> : <StatusPill tone="positive">Ada</StatusPill>),
          },
        ]}
      />
    </div>
  )
}

async function StockContent({ searchParams }: { searchParams: PageProps<"/stok">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const params = await searchParams
  const location = locationParams(params)
  await connection()
  const now = new Date()
  const ctx = appContext()
  const filter = { ...location, now }

  const [overview, outOfStock, expiring, perMonth, inScope, live] = await orNotFound(
    Promise.all([
      stockOverview(ctx, user, filter),
      listOutOfStock(ctx, user, filter),
      listExpiringSoon(ctx, user, filter),
      stockoutsPerMonth(ctx, user, filter),
      liveStoresIn(ctx, user, filter),
      liveStoresIn(ctx, user, {}),
    ]),
  )
  const regions = [...new Map(live.map((s) => [s.regionId, { id: s.regionId, name: s.regionName }])).values()]
  const tab = TABS.find((t) => t === params.tab) ?? "habis"
  const levelStore = location.storeId ?? inScope[0]?.id
  const storeManager = user.scope.kind === "store"
  const exportOptions: ExportOptions = {
    params: { wilayah: location.regionId, toko: location.storeId },
    place: placeLabel(live, location),
  }

  return (
    <>
      <PageHeader
        title="Stok"
        description={
          overview.latestStockPullAt
            ? `Tarikan stok terakhir ${formatMoment(overview.latestStockPullAt, now)} WIB`
            : "Belum ada tarikan stok"
        }
        actions={
          <LocationFilter
            regions={regions}
            stores={live.map((s) => ({ id: s.id, name: s.name, regionId: s.regionId }))}
            regionId={location.regionId}
            storeId={location.storeId}
          />
        }
      />
      <Kpis overview={overview} now={now} />
      <Panel>
        <UnderlineTabs
          label="Data stok"
          defaultValue={tab}
          tabs={[
            {
              value: "habis",
              label: `Stok habis (${formatNumber(outOfStock.length)})`,
              content: (
                <Exportable table="stok-habis" title="Ekspor stok habis" options={exportOptions}>
                  {storeManager ? (
                    <OutOfStockTable rows={outOfStock} now={now} variant="store" weekday={weekdayName(now)} />
                  ) : (
                    <OutOfStockTable rows={outOfStock} now={now} variant="full" />
                  )}
                </Exportable>
              ),
            },
            {
              value: "kedaluwarsa",
              label: "Kedaluwarsa dalam 7 hari",
              content: (
                <Exportable table="kedaluwarsa" title="Ekspor batch kedaluwarsa" options={exportOptions}>
                  <ExpiringTable rows={expiring} showStore={!storeManager} />
                </Exportable>
              ),
            },
            { value: "per-bulan", label: "Kejadian stockout per bulan", content: <PerMonthTables data={perMonth} exportOptions={exportOptions} /> },
            {
              value: "level",
              label: "Level stok",
              content: levelStore ? (
                <Suspense fallback={<LoadingState cards={0} />}>
                  <LevelTable storeId={levelStore} now={now} hint={location.storeId === undefined && inScope.length > 1} />
                </Suspense>
              ) : (
                <EmptyState title="Belum ada toko" />
              ),
            },
          ]}
        />
      </Panel>
    </>
  )
}

export default function StokPage(props: PageProps<"/stok">) {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <StockContent searchParams={props.searchParams} />
    </Suspense>
  )
}
