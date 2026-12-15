import { TriangleAlertIcon } from "lucide-react"
import type { ReactNode } from "react"

import { LogoMark } from "@/components/shell/logo"
import { DeltaText } from "@/components/widgets/delta-text"
import {
  formatBusinessDay,
  formatDateShort,
  formatDayRange,
  formatNumber,
  formatPercent,
  formatRupiah,
  formatRupiahShort,
  formatTimeWib,
} from "@/lib/format"
import type { ReportData, ReportProduct } from "@/lib/monitoring/reports"
import { cn } from "@/lib/utils"

/**
 * The PDF Report (board 11), laid out for A4 portrait. Chromium prints it
 * from the internal print page; page numbers come from its footer template.
 */
export function ReportDocument({ data }: { data: ReportData }) {
  const { sales, range } = data
  const nonMemberShare = sales.memberShare === null ? null : 1 - sales.memberShare
  return (
    <article data-report-ready className="mx-auto flex w-full max-w-[186mm] flex-col gap-5 bg-surface text-[13px] leading-5 text-content">
      <header className="flex items-start justify-between gap-6 border-b-2 border-brand pb-5">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <h1 className="text-xl leading-7 font-semibold">Laporan monitoring</h1>
            <p className="text-content-secondary">Sentosa Mart</p>
          </div>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 text-[12.5px]">
          <dt className="text-content-secondary">Cakupan</dt>
          <dd className="font-medium">{data.scope.label}</dd>
          <dt className="text-content-secondary">Periode</dt>
          <dd className="font-medium">{formatDayRange(range.from, range.to)}</dd>
          <dt className="text-content-secondary">Dibuat</dt>
          <dd>
            {formatDateShort(data.generatedAt)}, {formatTimeWib(data.generatedAt)}, {data.generatedBy}
          </dd>
        </dl>
      </header>

      {data.lateNow > 0 && (
        <p className="flex items-center gap-2.5 rounded-lg border border-warning-solid bg-warning-bg px-4 py-2.5">
          <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
          {data.lateNow} toko datanya telat saat laporan dibuat. Angka {formatDayRange(range.to, range.to).replace(/ \d{4}$/, "")} belum lengkap.
        </p>
      )}

      <section className="grid grid-cols-4 gap-3">
        <Kpi label="Total penjualan" value={formatRupiahShort(sales.netSales)}>
          {sales.change === null ? (
            <>Tidak ada pembanding</>
          ) : (
            <DeltaText
              change={sales.change}
              context={`dari ${formatDayRange(data.previousRange.from, data.previousRange.to, { short: true })}`}
            />
          )}
        </Kpi>
        <Kpi label="Kejadian stockout" value={formatNumber(data.stockouts)}>
          {formatNumber(data.expiringSoon.reduce((n, p) => n + p.batches, 0))} batch kedaluwarsa ≤ 7 hari
        </Kpi>
        <Kpi label="Member aktif" value={formatNumber(data.members.active)}>
          {formatNumber(data.members.newMembers)} baru · {formatNumber(data.members.inactive)} tidak aktif
        </Kpi>
        <Kpi label="Porsi penjualan member" value={sales.memberShare === null ? "–" : formatPercent(sales.memberShare)}>
          {nonMemberShare === null ? "Belum ada penjualan" : `non-member ${formatPercent(nonMemberShare)}`}
        </Kpi>
      </section>

      {data.breakdown && (
        <Section title={data.breakdown.level === "region" ? "Penjualan per wilayah" : "Penjualan per toko"}>
          <Table
            head={[
              data.breakdown.level === "region" ? "Wilayah" : "Toko",
              ...(data.breakdown.level === "region" ? [{ label: "Toko", numeric: true }] : []),
              { label: "Penjualan", numeric: true },
              { label: "Porsi", numeric: true },
              { label: "vs periode lalu", numeric: true },
            ]}
            rows={data.breakdown.rows.map((r) => [
              <span key="n" className="font-medium">{r.name}</span>,
              ...(data.breakdown!.level === "region" ? [formatNumber(r.storeCount)] : []),
              formatRupiah(r.netSales),
              r.share === null ? "–" : formatPercent(r.share),
              r.change === null ? "–" : <DeltaText key="d" change={r.change} />,
            ])}
          />
        </Section>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Section title="10 produk terlaris">
          <ProductTable products={data.topProducts} empty="Belum ada penjualan di periode ini." />
        </Section>
        <Section title="10 produk paling sepi">
          <ProductTable products={data.slowestProducts} empty="Belum ada produk yang dijual di periode ini." />
        </Section>
      </div>

      <Section title="Produk hampir kedaluwarsa (≤ 7 hari, stok saat laporan dibuat)">
        {data.expiringSoon.length === 0 ? (
          <Empty>Tidak ada batch yang kedaluwarsa dalam 7 hari.</Empty>
        ) : (
          <Table
            compact
            head={[
              "Produk",
              { label: "Batch", numeric: true },
              { label: "Jumlah", numeric: true },
              { label: "Toko", numeric: true },
              { label: "Kedaluwarsa terdekat", numeric: true },
            ]}
            rows={data.expiringSoon.map((p) => [
              p.name,
              formatNumber(p.batches),
              formatNumber(p.quantity),
              formatNumber(p.stores),
              formatBusinessDay(p.earliestExpiry),
            ])}
          />
        )}
      </Section>

      <Section title="Toko dengan data telat">
        {data.lateStores.length === 0 ? (
          <Empty>Tidak ada toko yang datanya telat selama periode ini.</Empty>
        ) : (
          <Table
            head={["Toko", "Wilayah", { label: "Kali telat", numeric: true }]}
            rows={data.lateStores.map((s) => [
              <span key="n" className="font-medium">{s.name}</span>,
              s.regionName,
              formatNumber(s.latePeriods),
            ])}
          />
        )}
      </Section>
    </article>
  )
}

function Kpi({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-stroke px-3.5 py-3 break-inside-avoid">
      <span className="text-content-secondary">{label}</span>
      <span className="text-xl leading-7 font-semibold tabular-nums">{value}</span>
      <span className="text-xs leading-4 text-content-secondary">{children}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold break-after-avoid">{title}</h2>
      {children}
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-page px-3 py-2.5 text-content-secondary">{children}</p>
}

type Head = string | { label: string; numeric: boolean }

function Table({ head, rows, compact = false }: { head: Head[]; rows: ReactNode[][]; compact?: boolean }) {
  const numeric = head.map((h) => typeof h !== "string" && h.numeric)
  return (
    <table className={cn("w-full border-collapse", compact && "text-xs leading-4")}>
      <thead>
        <tr className="bg-page text-left text-content-secondary">
          {head.map((h, i) => (
            <th key={i} className={cn("px-2.5 py-1.5 font-medium", numeric[i] && "text-right")}>
              {typeof h === "string" ? h : h.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, r) => (
          <tr key={r} className="border-b border-stroke break-inside-avoid">
            {cells.map((cell, i) => (
              <td key={i} className={cn("px-2.5 py-1.5", numeric[i] && "text-right tabular-nums")}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ProductTable({ products, empty }: { products: ReportProduct[]; empty: string }) {
  if (products.length === 0) return <Empty>{empty}</Empty>
  return (
    <Table
      compact
      head={["Produk", { label: "Penjualan", numeric: true }]}
      rows={products.map((p) => [p.name, formatRupiah(p.netSales)])}
    />
  )
}
