import type { Metadata } from "next"
import { connection } from "next/server"
import Link from "next/link"
import { Suspense } from "react"

import { RecentAlertsPanel } from "@/components/alerts/alert-parts"
import { ActionPanel } from "@/components/dashboard/action-panel"
import { AttentionStoresPanel, FreshnessPanel, IncompletePill } from "@/components/dashboard/data-panels"
import { MemberSummaryPanel } from "@/components/members/member-panels"
import { ExpiringTable, OutOfStockTable } from "@/components/stock/stock-tables"
import {
  CategoryPanel,
  Delta,
  HourlyPanel,
  RegionBarsPanel,
  SalesKpiRow,
  StoreBarsPanel,
  TopProductsPanel,
  TopStoresPanel,
} from "@/components/sales/sales-panels"
import { buttonVariants } from "@/components/ui/button"
import { KpiCard } from "@/components/widgets/kpi-card"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel, PanelLink } from "@/components/widgets/panel"
import { SegmentedControl } from "@/components/widgets/segmented-control"
import { ExportButton } from "@/components/widgets/export-button"
import { EmptyState, LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { businessDayOf, timeOfBusinessDay } from "@/lib/business-day"
import { formatDateLong, formatNumber, formatPercent, formatRupiahShort, weekdayName } from "@/lib/format"
import { listAlerts, salesDropsToday } from "@/lib/monitoring/alert-history"
import type { ActingUser } from "@/lib/monitoring/context"
import { dataFreshness, lateStores } from "@/lib/monitoring/late"
import { memberShare, membersByHomeStore } from "@/lib/monitoring/members"
import {
  salesByCategory,
  salesByHour,
  salesByProduct,
  salesByRegion,
  salesByStore,
  salesSummary,
  type SalesFilter,
} from "@/lib/monitoring/sales"
import { listVisibleStores } from "@/lib/monitoring/scope"
import { listExpiringSoon, listOutOfStock, stockOverview } from "@/lib/monitoring/stock"
import { hrefWith, parseSalesPeriod, PERIOD_LABELS } from "@/lib/sales-period"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Ringkasan · Sentosa Mart" }

const PERIODS = ["hari-ini", "7-hari", "30-hari"] as const

const TITLE = { "hari-ini": "hari ini", "7-hari": "7 hari", "30-hari": "30 hari" } as const

function NoSalesYet() {
  return (
    <Panel>
      <EmptyState
        title="Belum ada data penjualan"
        description="Toko di cakupanmu belum pernah ditarik datanya. Data muncul setelah tarikan pertama."
      />
    </Panel>
  )
}

/** "Buat laporan PDF": the Laporan builder, pre-filled with this view's scope and period. */
function ReportLink({ params }: { params: Record<string, string | number> }) {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]))
  return (
    <Link href={`/laporan?${query.toString()}`} className={buttonVariants()}>
      Buat laporan PDF
    </Link>
  )
}

async function StoreManagerSummary({ user, filter }: { user: ActingUser; filter: SalesFilter }) {
  const ctx = appContext()
  const [store] = await listVisibleStores(ctx, user)
  const header = (
    <PageHeader
      title={store.name}
      description={`${store.regionName} · ${formatDateLong(filter.now)}`}
      actions={
        <ReportLink
          params={{ cakupan: "toko", toko: store.id, dari: businessDayOf(filter.now), sampai: businessDayOf(filter.now) }}
        />
      }
    />
  )
  if (store.status === "not_connected") {
    return (
      <>
        {header}
        <Panel title={store.name} aside={<StatusPill tone="info">Toko baru</StatusPill>}>
          <EmptyState title="Belum ada data" description="Data muncul setelah tarikan pertama dari sistem toko." />
        </Panel>
      </>
    )
  }
  const [summary, hours, products, stock, outOfStock, expiring, late, drops] = await Promise.all([
    salesSummary(ctx, user, filter),
    salesByHour(ctx, user, filter),
    salesByProduct(ctx, user, filter, { limit: 5 }),
    stockOverview(ctx, user, { now: filter.now }),
    listOutOfStock(ctx, user, { now: filter.now }),
    listExpiringSoon(ctx, user, { now: filter.now }),
    lateStores(ctx, user, {}),
    salesDropsToday(ctx, user, { now: filter.now }),
  ])
  const { figures, comparison } = summary
  return (
    <>
      {header}
      <ActionPanel
        overview={stock}
        storeManager
        data={{ connected: 1, late: late.size, latestSalesPull: null }}
        salesDrops={drops}
      />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <KpiCard
          label="Penjualan hari ini"
          value={
            late.size > 0 ? (
              <span className="flex flex-wrap items-baseline gap-2">
                {formatRupiahShort(figures.netSales)}
                <IncompletePill />
              </span>
            ) : (
              formatRupiahShort(figures.netSales)
            )
          }
          caption={<Delta change={comparison?.netSales} context={comparison ? `dari ${comparison.label}` : undefined} />}
          rows={[
            { label: "Transaksi", value: formatNumber(figures.transactions) },
            {
              label: "Porsi penjualan member",
              value: figures.memberShare === null ? "–" : formatPercent(figures.memberShare),
            },
          ]}
        />
        <Panel title="Stok habis">
          <OutOfStockTable rows={outOfStock} now={filter.now} variant="store" weekday={weekdayName(filter.now)} />
        </Panel>
      </div>
      {expiring.length > 0 && (
        <Panel
          title="Kedaluwarsa dalam 7 hari"
          aside={<ExportButton table="kedaluwarsa" title="Ekspor batch kedaluwarsa" scope={store.name} />}
        >
          <ExpiringTable rows={expiring} showStore={false} />
        </Panel>
      )}
      <TopProductsPanel title="Produk terlaris hari ini" products={products} />
      <HourlyPanel
        hours={hours}
        isToday
        currentHour={Math.floor(timeOfBusinessDay(summary.period.end) / 3_600_000)}
        weekdayLabel={weekdayName(filter.now)}
      />
    </>
  )
}

async function SummaryContent({ searchParams }: { searchParams: PageProps<"/ringkasan">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const params = await searchParams
  await connection()
  const now = new Date()

  if (user.role === "store_manager") {
    return <StoreManagerSummary user={user} filter={{ period: { choice: "hari-ini" }, now }} />
  }

  const period = parseSalesPeriod(params, PERIODS)
  const filter: SalesFilter = { period, now }
  const ctx = appContext()
  const regional = user.scope.kind === "region"
  const [summary, hours, categories, regions, stores, products, stock, allOut, members, late, freshness, drops, alerts] =
    await Promise.all([
    salesSummary(ctx, user, filter),
    salesByHour(ctx, user, filter),
    salesByCategory(ctx, user, filter),
    salesByRegion(ctx, user, filter),
    salesByStore(ctx, user, filter),
    salesByProduct(ctx, user, filter, { limit: 5 }),
    stockOverview(ctx, user, { now }),
    listOutOfStock(ctx, user, { now }),
    membersByHomeStore(ctx, user, { now }),
    lateStores(ctx, user, {}),
    dataFreshness(ctx, user, { now }),
    salesDropsToday(ctx, user, { now }),
    // Regional Managers see the Alerts emailed to them (board 13); all-Store roles the latest in scope (board 01).
    listAlerts(ctx, user, { toMe: regional, limit: 3 }),
  ])
  const outOfStock = allOut.slice(0, 5)
  const outByStore = new Map<number, number>()
  for (const row of allOut) outByStore.set(row.storeId, (outByStore.get(row.storeId) ?? 0) + 1)
  const allStores = user.scope.kind === "all"
  const share = await memberShare(ctx, user, { range: summary.period })
  const isToday = period.choice === "hari-ini"
  const periodTitle = TITLE[period.choice as keyof typeof TITLE]
  const weekday = weekdayName(now)
  const weekdayLabel = isToday && summary.comparison ? weekday : null
  const comparisonHeader = isToday ? `vs ${weekday}` : "vs sebelumnya"

  return (
    <>
      <PageHeader
        title={regional ? `Ringkasan ${regions[0]?.name ?? ""}` : `Ringkasan ${periodTitle}`}
        description={`${formatDateLong(now)} · ${regional ? "" : `${summary.regionCount} wilayah, `}${summary.storeCount} toko`}
        actions={
          <>
            <SegmentedControl
              label="Periode"
              value={period.choice}
              options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABELS[p], href: hrefWith("/ringkasan", { choice: p }) }))}
            />
            <ReportLink
              params={{
                ...(regional && regions[0] ? { cakupan: "wilayah", wilayah: regions[0].id } : { cakupan: "semua" }),
                dari: summary.period.from,
                sampai: summary.period.to,
              }}
            />
          </>
        }
      />
      <ActionPanel
        overview={stock}
        storeManager={false}
        data={{
          connected: freshness.connected,
          late: late.size,
          latestSalesPull: freshness.kinds[0].latest,
          statusHref: allStores ? "/status-data" : undefined,
        }}
        salesDrops={drops}
      />
      {summary.connectedStoreCount === 0 ? (
        <NoSalesYet />
      ) : (
        <>
          <SalesKpiRow summary={summary} incomplete={late.size > 0} />
          <div className="flex flex-wrap items-stretch gap-3">
            <HourlyPanel
              className="flex-[2_1_560px]"
              hours={hours}
              isToday={isToday}
              currentHour={Math.floor(timeOfBusinessDay(summary.period.end) / 3_600_000)}
              weekdayLabel={weekday}
            />
            <CategoryPanel className="flex-[1_1_340px]" categories={categories} />
          </div>
          <div className="flex flex-wrap items-stretch gap-3">
            {regional ? (
              <StoreBarsPanel
                className="flex-[3_1_480px]"
                stores={stores}
                weekdayLabel={weekdayLabel}
                href={hrefWith("/penjualan", period, { wilayah: regions[0]?.id ?? "" })}
              />
            ) : (
              <RegionBarsPanel
                className="flex-[3_1_480px]"
                regions={regions}
                weekdayLabel={weekdayLabel}
                href={hrefWith("/penjualan", period)}
              />
            )}
            <div className="flex flex-[2_1_340px] flex-col gap-3">
              <Panel
                title="Stok habis"
                aside={stock.outOfStock.products > 0 && <PanelLink href="/stok">Semua</PanelLink>}
              >
                <OutOfStockTable rows={outOfStock} now={now} variant="compact" />
              </Panel>
              <MemberSummaryPanel share={share} totals={members.totals} byStore={regional} />
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <AttentionStoresPanel
              className="flex-[3_1_560px]"
              stores={stores}
              outOfStock={outByStore}
              late={late}
              now={now}
              periodTitle={periodTitle}
              comparisonHeader={comparisonHeader}
            />
            <TopStoresPanel
              className="flex-[2_1_380px]"
              title={`Toko terlaris ${periodTitle}`}
              comparisonHeader={comparisonHeader}
              stores={stores.filter((s) => s.status === "connected").slice(0, 5)}
            />
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <TopProductsPanel
              className="flex-[1_1_340px]"
              title={`Produk terlaris ${periodTitle}`}
              products={products}
            />
            <RecentAlertsPanel
              className="flex-[1_1_340px]"
              title={regional ? "Alert ke email kamu" : "Alert terbaru"}
              alerts={alerts.rows}
              now={now}
              showRecipients={!regional}
            />
            <FreshnessPanel
              className="flex-[1_1_340px]"
              freshness={freshness}
              now={now}
              detailHref={allStores ? "/status-data" : undefined}
            />
          </div>
        </>
      )}
    </>
  )
}

export default function RingkasanPage(props: PageProps<"/ringkasan">) {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <SummaryContent searchParams={props.searchParams} />
    </Suspense>
  )
}
