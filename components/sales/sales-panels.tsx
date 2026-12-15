import type { ReactNode } from "react"

import { BarList } from "@/components/widgets/bar-list"
import { IncompletePill } from "@/components/dashboard/data-panels"
import { ChartLegend } from "@/components/widgets/chart-legend"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { DeltaText } from "@/components/widgets/delta-text"
import { HourlyBarChart } from "@/components/widgets/hourly-bar-chart"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { Panel, PanelFooter, PanelLink } from "@/components/widgets/panel"
import { SparkBars } from "@/components/widgets/spark-bars"
import { EmptyState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatDateShort, formatNumber, formatPercent, formatRupiah, formatRupiahShort } from "@/lib/format"
import { startOfBusinessDay } from "@/lib/business-day"
import type {
  CategorySales,
  HourlySales,
  ProductSalesRow,
  RegionSalesRow,
  SalesScopeSummary,
  StoreSalesRow,
} from "@/lib/monitoring/sales"

/** "▲ 3,1% vs rata-rata Sabtu", or nothing without a comparison. */
export function Delta({ change, context, unit }: { change: number | null | undefined; context?: string; unit?: "points" }) {
  if (change === null || change === undefined) return null
  return <DeltaText change={change} unit={unit} context={context} />
}

/** The KPI row of Ringkasan: Net Sales, transactions, average per transaction and Member Share, with 7-day sparks. */
export function SalesKpiRow({ summary, incomplete = false }: { summary: SalesScopeSummary; incomplete?: boolean }) {
  const { figures, comparison, daily } = summary
  const spark = (value: (d: (typeof daily)[number]) => number, format: (v: number) => string) => (
    <SparkBars
      points={daily.map((d) => ({ label: formatDateShort(startOfBusinessDay(d.businessDay)), value: value(d) }))}
      formatValue={format}
    />
  )
  const context = comparison ? `vs ${comparison.label}` : undefined
  return (
    <KpiGrid min={190}>
      <KpiCard
        size="md"
        label="Penjualan"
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
        caption={<Delta change={comparison?.netSales} context={context} />}
        spark={spark((d) => d.figures.netSales, (v) => formatRupiahShort(v))}
      />
      <KpiCard
        size="md"
        label="Transaksi"
        value={formatNumber(figures.transactions)}
        caption={<Delta change={comparison?.transactions} context={context} />}
        spark={spark((d) => d.figures.transactions, (v) => formatNumber(v))}
      />
      <KpiCard
        size="md"
        label="Rata-rata per transaksi"
        value={figures.averagePerTransaction === null ? "–" : formatRupiah(Math.round(figures.averagePerTransaction))}
        caption={<Delta change={comparison?.averagePerTransaction} context={context} />}
        spark={spark((d) => d.figures.averagePerTransaction ?? 0, (v) => formatRupiah(Math.round(v)))}
      />
      <KpiCard
        size="md"
        label="Porsi penjualan member"
        value={figures.memberShare === null ? "–" : formatPercent(figures.memberShare)}
        caption={<Delta change={comparison?.memberSharePoints} unit="points" context={context} />}
        spark={spark((d) => d.figures.memberShare ?? 0, (v) => formatPercent(v))}
      />
    </KpiGrid>
  )
}

export function HourlyPanel({
  hours,
  isToday,
  currentHour,
  weekdayLabel,
  className,
}: {
  hours: HourlySales[]
  isToday: boolean
  currentHour: number
  weekdayLabel: string
  className?: string
}) {
  // Opening hours of the demo Stores, with an hour of margin either side.
  const shown = hours.filter((h) => h.hour >= 6 && h.hour <= 23)
  const hasAverage = shown.some((h) => h.average !== null)
  return (
    <Panel
      className={className}
      title="Penjualan per jam"
      aside={
        <ChartLegend
          items={[
            { swatch: "brand", label: isToday ? "Hari ini" : "Periode ini" },
            ...(isToday ? [{ swatch: "hatch" as const, label: "Jam berjalan" }] : []),
            ...(hasAverage ? [{ swatch: "average" as const, label: `Rata-rata ${weekdayLabel}` }] : []),
          ]}
        />
      }
    >
      <HourlyBarChart
        data={shown.map((h) => ({ hour: h.hour, value: h.netSales, average: h.average ?? undefined }))}
        currentHour={isToday ? currentHour : undefined}
        averageLabel={`rata-rata ${weekdayLabel}`}
      />
    </Panel>
  )
}

export function CategoryPanel({ categories, className }: { categories: CategorySales[]; className?: string }) {
  return (
    <Panel className={className} title="Penjualan per kategori">
      {categories.length === 0 ? (
        <EmptyState title="Belum ada penjualan" />
      ) : (
        <BarList
          items={categories.map((c) => ({
            label: c.category,
            value: c.share,
            display: <strong>{formatPercent(c.share)}</strong>,
            title: `${c.category}: ${formatRupiah(c.netSales)}`,
          }))}
        />
      )}
    </Panel>
  )
}

function salesDisplay(netSales: number, change: number | null): ReactNode {
  return (
    <>
      <strong>{formatRupiahShort(netSales)}</strong> {change !== null && <DeltaText className="text-xs" change={change} />}
    </>
  )
}

export function RegionBarsPanel({
  regions,
  weekdayLabel,
  href,
  className,
}: {
  regions: RegionSalesRow[]
  weekdayLabel: string | null
  href: string
  className?: string
}) {
  return (
    <Panel
      className={className}
      title="Penjualan per wilayah"
      aside={
        <ChartLegend
          items={[
            { swatch: "brand", label: "Periode ini" },
            ...(weekdayLabel ? [{ swatch: "average" as const, label: `Rata-rata ${weekdayLabel}` }] : []),
          ]}
        />
      }
    >
      <BarList
        labelWidth={172}
        valueWidth={148}
        items={regions.map((r) => ({
          label: r.name,
          meta: `${r.storeCount} toko${r.netSalesPerStore !== null ? ` · ${formatRupiahShort(r.netSalesPerStore)} per toko` : ""}`,
          value: r.netSales,
          marker: r.baselineNetSales ?? undefined,
          display: salesDisplay(r.netSales, r.change),
        }))}
      />
      <PanelFooter>
        <PanelLink href={href}>Bandingkan wilayah</PanelLink>
      </PanelFooter>
    </Panel>
  )
}

export function StoreBarsPanel({
  stores,
  weekdayLabel,
  href,
  className,
}: {
  stores: StoreSalesRow[]
  weekdayLabel: string | null
  href: string
  className?: string
}) {
  return (
    <Panel
      className={className}
      title="Penjualan per toko"
      aside={
        <ChartLegend
          items={[
            { swatch: "brand", label: "Periode ini" },
            ...(weekdayLabel ? [{ swatch: "average" as const, label: `Rata-rata ${weekdayLabel}` }] : []),
          ]}
        />
      }
    >
      <BarList
        labelWidth={150}
        valueWidth={140}
        items={stores.map((s) => ({
          label: s.name,
          value: s.netSales,
          marker: s.baselineNetSales ?? undefined,
          display:
            s.status === "not_connected" ? <StatusPill tone="info">Toko baru</StatusPill> : salesDisplay(s.netSales, s.change),
        }))}
      />
      <PanelFooter>
        <PanelLink href={href}>Telusuri per produk</PanelLink>
      </PanelFooter>
    </Panel>
  )
}

export function TopStoresPanel({
  stores,
  title,
  comparisonHeader,
  className,
}: {
  stores: StoreSalesRow[]
  title: string
  comparisonHeader: string
  className?: string
}) {
  return (
    <Panel className={className} title={title}>
      <DataTable<StoreSalesRow>
        rows={stores}
        rowKey={(s) => String(s.id)}
        minWidth={380}
        empty={<EmptyState title="Belum ada penjualan" />}
        columns={[
          { key: "store", header: "Toko", rowHeader: true, cell: (s) => <CellTitle title={s.name} meta={s.regionName} /> },
          { key: "sales", header: "Penjualan", align: "right", cell: (s) => formatRupiah(s.netSales) },
          {
            key: "change",
            header: comparisonHeader,
            align: "right",
            cell: (s) => (s.change === null ? <span className="text-content-tertiary">–</span> : <DeltaText change={s.change} />),
          },
        ]}
      />
    </Panel>
  )
}

export function TopProductsPanel({
  products,
  title,
  className,
}: {
  products: ProductSalesRow[]
  title: string
  className?: string
}) {
  return (
    <Panel className={className} title={title}>
      {products.length === 0 ? (
        <EmptyState title="Belum ada penjualan" />
      ) : (
        <BarList
          labelWidth={170}
          valueWidth={84}
          items={products.map((p) => ({
            label: p.name,
            value: p.netSales,
            display: <strong>{formatRupiahShort(p.netSales)}</strong>,
            title: `${p.name} (${p.code}): ${formatRupiah(p.netSales)}`,
          }))}
        />
      )}
    </Panel>
  )
}
