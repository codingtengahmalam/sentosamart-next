import type { Metadata } from "next"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

import { AppShell } from "@/components/shell/app-shell"
import { LogoLockup, LogoMark } from "@/components/shell/logo"
import { SidebarNav } from "@/components/shell/sidebar-nav"
import { Topbar } from "@/components/shell/topbar"
import { Button } from "@/components/ui/button"
import { ActionCallout, ActionCalloutGrid } from "@/components/widgets/action-callout"
import { BarList } from "@/components/widgets/bar-list"
import { ChartLegend } from "@/components/widgets/chart-legend"
import { CellLink, CellTitle, DataTable } from "@/components/widgets/data-table"
import { DeltaText } from "@/components/widgets/delta-text"
import { DrillBreadcrumb } from "@/components/widgets/drill-breadcrumb"
import { ExportDialog } from "@/components/widgets/export-dialog"
import {
  GroupedBarCaptions,
  GroupedBarChart,
} from "@/components/widgets/grouped-bar-chart"
import { HourlyBarChart } from "@/components/widgets/hourly-bar-chart"
import { InlineBanner } from "@/components/widgets/inline-banner"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { NotFoundCard } from "@/components/widgets/not-found-card"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel, PanelFooter, PanelLink } from "@/components/widgets/panel"
import { ProgressSplit } from "@/components/widgets/progress-split"
import { SearchInput } from "@/components/widgets/search-input"
import { ShareBars } from "@/components/widgets/share-bar"
import { SparkBars } from "@/components/widgets/spark-bars"
import { StatTiles } from "@/components/widgets/stat-tiles"
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoResultsState,
} from "@/components/widgets/states"
import { expiryTone, StatusPill } from "@/components/widgets/status-pill"
import { UnderlineTabs } from "@/components/widgets/underline-tabs"
import {
  formatDateLong,
  formatDateShort,
  formatDelta,
  formatDuration,
  formatNumber,
  formatPercent,
  formatPointsDelta,
  formatRupiah,
  formatRupiahShort,
  formatTimeWib,
  weekdayName,
} from "@/lib/format"
import { menuForRole } from "@/lib/navigation"
import { ROLE_LABELS, ROLES } from "@/lib/roles"
import { BellIcon } from "lucide-react"

import {
  ChipsDemo,
  ConfirmDemo,
  DateRangeDemo,
  PeriodDemo,
  RadioDemo,
  SelectDemo,
  SwitchDemo,
  ToastDemo,
} from "./interactive"
import {
  attentionStores,
  categories,
  expiring,
  hourly,
  regions,
  SAMPLE_NOW,
  sparkSales,
  sparkTransactions,
  topProducts,
  type StoreSample,
} from "./sample-data"

export const metadata: Metadata = { title: "Katalog komponen · Sentosa Mart" }

const BADGES = { stok: 27, alert: 7, statusData: 3 }
const weekday = weekdayName(SAMPLE_NOW)
const vsWeekday = `vs rata-rata ${weekday}`

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-3">
      <h2 className="border-b border-stroke pb-2 text-xs font-semibold tracking-wide text-content-tertiary uppercase">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Variant({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-xs text-content-secondary">{label}</span>
      {children}
    </div>
  )
}

/** Dev-only: every shared component with sample data, to check against docs/design. */
export default function ComponentCatalogPage() {
  if (process.env.NODE_ENV === "production") notFound()

  return (
    <AppShell
      role="bi_lead"
      badges={BADGES}
      activeId="ringkasan"
      userName="Dewi Lestari"
      crumbs={[{ label: "Dev" }, { label: "Katalog komponen" }]}
      freshness={{ label: `Penjualan per ${formatTimeWib(SAMPLE_NOW)}` }}
    >
      <PageHeader
        title="Katalog komponen"
        description="Semua komponen bersama dengan data contoh. Hanya ada di mode pengembangan."
      />

      <Section id="shell" title="Sidebar per peran">
        <div className="flex gap-3 overflow-x-auto pb-2">
          {ROLES.map((role) => (
            <Variant key={role} label={ROLE_LABELS[role]}>
              <div className="h-[640px] w-[232px] shrink-0 overflow-hidden rounded-lg border border-stroke">
                <SidebarNav
                  activeId={role === "admin" ? "beranda" : "ringkasan"}
                  menu={menuForRole(role, {
                    badges:
                      role === "store_manager"
                        ? { stok: 3, alert: 3 }
                        : role === "regional_manager"
                          ? { stok: 5, alert: 5 }
                          : BADGES,
                    simulatorEnabled: true,
                  })}
                />
              </div>
            </Variant>
          ))}
        </div>
      </Section>

      <Section id="topbar" title="Topbar">
        <div className="flex flex-col gap-3 overflow-hidden rounded-lg border border-stroke">
          <Topbar
            showSidebarTrigger={false}
            crumbs={[{ label: "Monitoring" }, { label: "Ringkasan" }]}
            freshness={{ label: "Penjualan per 23.45 WIB" }}
            user={{ name: "Dewi Lestari", roleLabel: ROLE_LABELS.bi_lead }}
          />
          <Topbar
            showSidebarTrigger={false}
            crumbs={[
              { label: "Monitoring" },
              { label: "Laporan", href: "/laporan" },
              { label: "Jadwal baru" },
            ]}
            freshness={{ label: "3 toko telat", tone: "warning" }}
            user={{ name: "Fajar Nugroho", roleLabel: ROLE_LABELS.store_manager }}
          />
        </div>
      </Section>

      <Section id="logo" title="Logo (opsi C, Monogram S)">
        <div className="flex flex-wrap items-center gap-6">
          <LogoLockup />
          <LogoMark className="size-24" />
          <LogoMark className="size-12" />
          <LogoMark className="size-8" />
          <LogoMark className="size-5" />
          <div className="rounded-lg bg-brand p-4">
            <LogoMark inverted className="size-12" />
          </div>
        </div>
      </Section>

      <Section id="page-header" title="Page header">
        <div className="flex flex-col gap-6 rounded-lg border border-dashed border-stroke-strong p-4">
          <PageHeader
            title="Ringkasan hari ini"
            description={`${formatDateLong(SAMPLE_NOW)} · 5 wilayah, 142 toko`}
            actions={
              <>
                <PeriodDemo />
                <Button>Buat laporan PDF</Button>
              </>
            }
          />
          <PageHeader
            back={{ label: "Laporan", href: "/laporan" }}
            title="Jadwal laporan baru"
          />
        </div>
      </Section>

      <Section id="callouts" title="Action callout">
        <Panel title="Perlu tindakan">
          <ActionCalloutGrid>
            <ActionCallout
              tone="negative"
              value="27 produk"
              description="Stok habis di 19 toko · restock sebelum toko buka"
              link={{ label: "Tinjau stok habis", href: "/stok" }}
            />
            <ActionCallout
              tone="warning"
              value="3 toko"
              description="Data telat lebih dari 2 jam · angka hari ini belum lengkap"
              link={{ label: "Cek status data toko", href: "/status-data" }}
            />
            <ActionCallout
              tone="info"
              value="1 toko"
              description={`Turun 20% atau lebih · SM Solo Baru ${formatDelta(-0.24)}`}
              link={{ label: "Telusuri penjualan", href: "/penjualan" }}
            />
            <ActionCallout
              tone="positive"
              value="25 / 25 toko"
              description="Data penjualan lengkap · tarikan terakhir 23.45"
              link={{ label: "Lihat penjualan toko", href: "/penjualan" }}
            />
          </ActionCalloutGrid>
        </Panel>
      </Section>

      <Section id="kpi" title="KPI cards">
        <Variant label="Dengan spark bar 7 hari (Ringkasan)">
          <KpiGrid min={190}>
            <KpiCard
              size="md"
              label="Penjualan"
              value={formatRupiahShort(4.82e9)}
              caption={<DeltaText change={0.031} context={vsWeekday} />}
              spark={<SparkBars points={sparkSales} formatValue={(v) => formatRupiahShort(v)} />}
            />
            <KpiCard
              size="md"
              label="Transaksi"
              value={formatNumber(61204)}
              caption={<DeltaText change={0.018} context={vsWeekday} />}
              spark={
                <SparkBars
                  points={sparkTransactions}
                  formatValue={(v) => formatNumber(v)}
                />
              }
            />
            <KpiCard
              size="md"
              label="Porsi penjualan member"
              value={formatPercent(0.416)}
              caption={<DeltaText change={0.009} unit="points" context={vsWeekday} />}
            />
          </KpiGrid>
        </Variant>
        <Variant label="Dasar (Penjualan, Stok, Member card)">
          <KpiGrid>
            <KpiCard
              label="Total penjualan"
              value={formatRupiahShort(4.82e9)}
              caption={<DeltaText change={0.031} context={`dari rata-rata ${weekday}`} />}
            />
            <KpiCard
              label="Produk habis sekarang"
              value="27"
              tone="negative"
              caption="di 19 toko"
            />
            <KpiCard
              label="Kedaluwarsa dalam 7 hari"
              value="312 batch"
              tone="warning"
              caption="4.870 unit di 96 toko"
            />
            <KpiCard
              label="Member aktif"
              value={formatNumber(186420)}
              tone="brand"
              caption="belanja dalam 60 hari terakhir (75,1%)"
            />
          </KpiGrid>
        </Variant>
        <Variant label="Dengan baris kunci-nilai (Store Manager)">
          <div className="max-w-[420px]">
            <KpiCard
              label="Penjualan hari ini"
              value={formatRupiahShort(33.1e6)}
              caption={<DeltaText change={0.008} context={`dari rata-rata ${weekday}`} />}
              rows={[
                { label: "Transaksi", value: "412" },
                { label: "Porsi penjualan member", value: formatPercent(0.41) },
                { label: "Member aktif", value: formatNumber(2140) },
              ]}
            />
          </div>
        </Variant>
      </Section>

      <Section id="delta" title="Delta text">
        <div className="flex flex-wrap gap-6">
          <DeltaText change={0.031} context={vsWeekday} />
          <DeltaText change={-0.24} />
          <DeltaText change={0.009} unit="points" context={vsWeekday} />
          <DeltaText change={-0.012} unit="points" />
          <DeltaText change={0} context="tidak berubah" />
        </div>
      </Section>

      <Section id="charts" title="Charts">
        <div className="flex flex-wrap items-stretch gap-3">
          <Panel
            className="flex-[2_1_560px]"
            title="Penjualan per jam"
            aside={
              <ChartLegend
                items={[
                  { swatch: "brand", label: "Hari ini" },
                  { swatch: "hatch", label: "Jam berjalan" },
                  { swatch: "average", label: `Rata-rata ${weekday}` },
                ]}
              />
            }
          >
            <HourlyBarChart
              data={hourly}
              currentHour={23}
              averageLabel={`rata-rata ${weekday}`}
            />
          </Panel>
          <Panel className="flex-[1_1_340px]" title="Penjualan per kategori">
            <BarList
              items={categories.map(([name, share]) => ({
                label: name,
                value: share,
                display: <strong>{formatPercent(share)}</strong>,
                title: `${name}: ${formatPercent(share)}`,
              }))}
            />
          </Panel>
        </div>

        <Panel
          title="Bandingkan wilayah"
          aside={
            <ChartLegend
              items={[
                { swatch: "brand", label: "Hari ini" },
                { swatch: "track", label: `Rata-rata ${weekday}, 4 minggu` },
              ]}
            />
          }
        >
          <GroupedBarChart
            data={regions.map((r) => ({ label: r.name, value: r.sales, comparison: r.average }))}
          />
          <GroupedBarCaptions
            items={regions.map((r) => ({
              label: r.name,
              detail: `${formatRupiahShort(r.sales, { unit: "M" })}, ${formatDelta(r.change)}`,
              tone: r.change < 0 ? "negative" : undefined,
            }))}
          />
        </Panel>

        <div className="flex flex-wrap items-stretch gap-3">
          <Panel
            className="flex-[3_1_480px]"
            title="Penjualan per wilayah"
            aside={
              <ChartLegend
                items={[
                  { swatch: "brand", label: "Hari ini" },
                  { swatch: "average", label: `Rata-rata ${weekday}` },
                ]}
              />
            }
          >
            <BarList
              labelWidth={172}
              valueWidth={148}
              max={2e9}
              items={regions.map((r) => ({
                label: r.name,
                meta: `${r.stores} toko · ${formatRupiahShort(r.sales / r.stores)} per toko`,
                value: r.sales,
                marker: r.average,
                display: (
                  <>
                    <strong>{formatRupiahShort(r.sales, { unit: "M" })}</strong>{" "}
                    <DeltaText className="text-xs" change={r.change} />
                  </>
                ),
              }))}
            />
            <PanelFooter>
              <PanelLink href="/penjualan">Bandingkan wilayah</PanelLink>
            </PanelFooter>
          </Panel>
          <Panel
            className="flex-[2_1_380px]"
            title="Member vs non-member"
            aside={
              <ChartLegend
                items={[
                  { swatch: "brand", label: "Member" },
                  { swatch: "track", label: "Non-member" },
                ]}
              />
            }
          >
            <ShareBars
              rows={[
                { label: "Nasional", share: 0.416, emphasis: true },
                ...regions.map((r) => ({ label: r.name, share: r.memberShare })),
              ]}
            />
            <StatTiles
              items={[
                { label: "Baru 30 hari", value: formatNumber(7912) },
                { label: "Aktif 60 hari", value: formatNumber(186420) },
                { label: "Tidak aktif", value: formatNumber(61890) },
              ]}
            />
          </Panel>
        </div>

        <div className="flex flex-wrap items-stretch gap-3">
          <Panel className="flex-[1_1_340px]" title="Produk terlaris hari ini">
            <BarList
              labelWidth={150}
              valueWidth={84}
              items={topProducts.map(([name, sales]) => ({
                label: name,
                value: sales,
                display: <strong>{formatRupiahShort(sales)}</strong>,
              }))}
            />
          </Panel>
          <Panel
            className="flex-[1_1_300px]"
            title="Kesegaran data"
            aside={<PanelLink href="/status-data">Detail</PanelLink>}
          >
            <div className="flex flex-col gap-3.5">
              <ProgressSplit label="Penjualan" onTime={139} total={142} caption="Tarikan terakhir 23.45" />
              <ProgressSplit label="Stok" onTime={139} total={142} caption="Tarikan terakhir 23.00" />
              <ProgressSplit label="Member" onTime={142} total={142} caption="Tarikan terakhir 23.00" />
            </div>
            <ChartLegend
              items={[
                { swatch: "positive", label: "Tepat waktu" },
                { swatch: "warning", label: "Telat" },
              ]}
            />
          </Panel>
        </div>
      </Section>

      <Section id="table" title="Data table">
        <Panel
          title="Toko yang perlu perhatian"
          aside={
            <ExportDialog
              title="Ekspor data penjualan"
              scope={`Cakupan: semua lokasi · ${formatDateShort(SAMPLE_NOW)}`}
              hrefs={{ xlsx: "#xlsx", csv: "#csv" }}
            />
          }
        >
          <DataTable<StoreSample>
            rows={attentionStores}
            rowKey={(s) => s.code}
            rowHref={(s) => `/penjualan?toko=${s.code}`}
            rowLabel={(s) => s.name}
            count={{ total: 142, noun: "toko" }}
            columns={[
              {
                key: "store",
                header: "Toko",
                width: "30%",
                rowHeader: true,
                cell: (s) => <CellTitle title={s.name} meta={s.region} />,
              },
              {
                key: "sales",
                header: "Penjualan hari ini",
                align: "right",
                cell: (s) => formatRupiah(s.sales),
              },
              {
                key: "change",
                header: `vs ${weekday}`,
                align: "right",
                cell: (s) =>
                  s.change === null ? (
                    <span className="text-content-tertiary">belum lengkap</span>
                  ) : (
                    <DeltaText change={s.change} />
                  ),
              },
              {
                key: "stockouts",
                header: "Stok habis",
                align: "right",
                cell: (s) =>
                  s.stockouts >= 3 ? (
                    <span className="font-semibold text-negative">{s.stockouts}</span>
                  ) : (
                    s.stockouts
                  ),
              },
              {
                key: "data",
                header: "Data",
                cell: (s) =>
                  s.late ? (
                    <StatusPill tone="warning">Telat sejak {s.late}</StatusPill>
                  ) : (
                    <StatusPill tone="positive">Lengkap</StatusPill>
                  ),
              },
              {
                key: "go",
                header: <span className="sr-only">Buka</span>,
                cell: () => <CellLink>Lihat</CellLink>,
              },
            ]}
          />
        </Panel>
        <Panel
          title="Kedaluwarsa dalam 7 hari"
          aside={
            <ExportDialog
              title="Ekspor batch kedaluwarsa"
              scope="Cakupan: SM Darmo · 7 hari ke depan"
              hrefs={{ csv: "#csv" }}
              csvOnly
            />
          }
        >
          <DataTable
            rows={expiring}
            rowKey={(b) => b.batch}
            selectedKey="SU-1102"
            columns={[
              { key: "product", header: "Produk", rowHeader: true, cell: (b) => b.product },
              { key: "batch", header: "Batch", cell: (b) => b.batch },
              { key: "qty", header: "Jumlah", align: "right", cell: (b) => formatNumber(b.qty) },
              { key: "expiry", header: "Kedaluwarsa", cell: (b) => formatDateShort(b.expiry) },
              {
                key: "left",
                header: "Sisa",
                cell: (b) => <StatusPill tone={expiryTone(b.days)}>{b.days} hari</StatusPill>,
              },
            ]}
          />
        </Panel>
        <Variant label="Tabel kosong">
          <DataTable
            rows={[] as StoreSample[]}
            rowKey={(s) => s.code}
            columns={[{ key: "name", header: "Toko", cell: (s) => s.name }]}
            empty={
              <EmptyState
                icon={BellIcon}
                title="Tidak ada alert data telat"
                description="24 jam terakhir"
              />
            }
          />
        </Variant>
      </Section>

      <Section id="navigation" title="Drill-down, tabs, segmented control, chips, selects, radio, tanggal, cari">
        <Panel>
          <Variant label="Drill-down breadcrumb">
            <div className="flex flex-col gap-2">
              <DrillBreadcrumb steps={[{ label: "Semua wilayah" }]} />
              <DrillBreadcrumb
                steps={[
                  { label: "Semua wilayah", href: "/penjualan" },
                  { label: "Jabodetabek", href: "/penjualan?wilayah=jabodetabek" },
                  { label: "SM Bekasi Timur" },
                ]}
              />
            </div>
          </Variant>
          <Variant label="Tabs">
            <UnderlineTabs
              label="Tampilan stok"
              tabs={[
                { value: "habis", label: "Stok habis (27)", content: <p>Daftar stok habis…</p> },
                { value: "exp", label: "Kedaluwarsa dalam 7 hari", content: <p>Batch…</p> },
                { value: "bulan", label: "Kejadian stockout per bulan", content: <p>Per bulan…</p> },
                { value: "level", label: "Level stok", content: <p>Level stok…</p> },
              ]}
            />
          </Variant>
          <Variant label="Segmented control">
            <PeriodDemo />
          </Variant>
          <Variant label="Filter chips">
            <ChipsDemo />
          </Variant>
          <Variant label="Select">
            <SelectDemo />
          </Variant>
          <Variant label="Radio cards dan radio biasa">
            <RadioDemo />
          </Variant>
          <Variant label="Rentang tanggal">
            <DateRangeDemo />
          </Variant>
          <Variant label="Cari">
            <SearchInput placeholder="Nama atau nomor HP" className="max-w-[320px]" />
          </Variant>
          <Variant label="Switch">
            <SwitchDemo />
          </Variant>
          <Variant label="Tombol">
            <div className="flex flex-wrap gap-2">
              <Button>Simpan jadwal</Button>
              <Button variant="outline">Batal</Button>
              <Button variant="secondary">+ Jadwal baru</Button>
              <Button variant="ghost">Tersier</Button>
              <Button variant="destructive-outline">Cabut akses</Button>
              <Button variant="destructive">Hapus</Button>
              <Button variant="link">Lihat contoh email</Button>
              <Button disabled>Nonaktif</Button>
              <Button size="sm" variant="outline">Kecil</Button>
            </div>
          </Variant>
        </Panel>
      </Section>

      <Section id="pills" title="Status pills">
        <div className="flex flex-wrap gap-2">
          <StatusPill tone="negative">Stok habis</StatusPill>
          <StatusPill tone="negative">Aktif</StatusPill>
          <StatusPill tone="negative">Gagal</StatusPill>
          <StatusPill tone="negative">2 hari</StatusPill>
          <StatusPill tone="warning">Data telat</StatusPill>
          <StatusPill tone="warning">Telat sejak 21.04</StatusPill>
          <StatusPill tone="warning">Belum lengkap</StatusPill>
          <StatusPill tone="warning">
            Telat {formatDuration((2 * 60 + 53) * 60_000)}
          </StatusPill>
          <StatusPill tone="info">Penjualan turun</StatusPill>
          <StatusPill tone="info">Toko baru</StatusPill>
          <StatusPill tone="positive">Lengkap</StatusPill>
          <StatusPill tone="positive">Tepat waktu</StatusPill>
          <StatusPill tone="positive">Terkirim</StatusPill>
          <StatusPill tone="positive">Pulih</StatusPill>
          <StatusPill tone="neutral">Netral</StatusPill>
          <StatusPill tone="brand">Data telat</StatusPill>
        </div>
      </Section>

      <Section id="banners" title="Inline banners">
        <div className="grid gap-3 md:grid-cols-2">
          <InlineBanner tone="warning" title="3 toko telat lebih dari 2 jam">
            Angka hari ini belum lengkap. <a href="/status-data">Lihat toko</a>
          </InlineBanner>
          <InlineBanner tone="negative" title="Laporan gagal dibuat">
            Rentang terlalu panjang untuk satu PDF. Persempit jadi 3 bulan atau pilih satu
            wilayah.
          </InlineBanner>
          <InlineBanner tone="info" title="Tarikan pertama sedang berjalan" icon={null}>
            90 hari riwayat penjualan SM Sanur Bypass.
          </InlineBanner>
          <InlineBanner
            tone="positive"
            title="File siap"
            action={
              <Button size="sm" variant="outline">
                Unduh
              </Button>
            }
          >
            penjualan-semua-lokasi-30-hari.xlsx
          </InlineBanner>
        </div>
      </Section>

      <Section id="dialogs" title="Dialog dan toast">
        <div className="flex flex-wrap gap-2">
          <ExportDialog
            title="Ekspor data penjualan"
            scope="Cakupan: Jabodetabek · 7 hari terakhir"
            hrefs={{ xlsx: "#xlsx", csv: "#csv" }}
          />
          <ExportDialog
            title="Ekspor baris penjualan"
            scope="Cakupan: semua lokasi · 90 hari"
            hrefs={{ csv: "#csv" }}
            csvOnly
            trigger={<Button variant="outline">Ekspor (hanya CSV)</Button>}
          />
          <ConfirmDemo />
          <ToastDemo />
        </div>
      </Section>

      <Section id="states" title="Kosong, loading dan error">
        <div className="grid gap-3 md:grid-cols-3">
          <Panel title="Loading">
            <LoadingState />
          </Panel>
          <Panel title="Penjualan per jam">
            <ErrorState
              title="Data penjualan gagal dimuat"
              retry={<Button variant="outline" size="sm">Coba lagi</Button>}
            />
          </Panel>
          <Panel title="Penjualan hari ini">
            <InlineBanner tone="warning" title="3 toko telat lebih dari 2 jam">
              Angka hari ini belum lengkap. <a href="/status-data">Lihat toko</a>
            </InlineBanner>
            <div className="flex items-center gap-2.5">
              <span className="text-2xl font-bold tabular-nums">{formatRupiahShort(4.82e9)}</span>
              <StatusPill tone="warning">Belum lengkap</StatusPill>
            </div>
          </Panel>
          <Panel
            title="SM Sanur Bypass"
            description="Bali dan Nusa Tenggara · ditambahkan 19.20"
            aside={<StatusPill tone="info">Toko baru</StatusPill>}
          >
            <EmptyState title="Belum ada data" description="Belum pernah ditarik" />
          </Panel>
          <Panel title="Alert, Jawa Timur">
            <EmptyState icon={BellIcon} title="Tidak ada alert data telat" description="24 jam terakhir" />
          </Panel>
          <Panel title="Member yang tidak belanja 60 hari">
            <SearchInput defaultValue="Wulandari" />
            <NoResultsState query="Wulandari" />
          </Panel>
        </div>
      </Section>

      <Section id="not-found" title="Halaman tidak ditemukan">
        <div className="rounded-lg bg-page pb-16">
          <NotFoundCard />
        </div>
      </Section>

      <Section id="formatters" title="Format angka dan waktu">
        <DataTable
          minWidth={480}
          rows={[
            ["formatRupiahShort(4,82 miliar)", formatRupiahShort(4.82e9)],
            ["formatRupiahShort(33,1 juta)", formatRupiahShort(33.1e6)],
            ["formatRupiahShort(78 ribu)", formatRupiahShort(78_000)],
            ["formatRupiah", formatRupiah(21_400_000)],
            ["formatNumber", formatNumber(61204)],
            ["formatPercent", formatPercent(0.416)],
            ["formatDelta", `${formatDelta(0.031)} / ${formatDelta(-0.24)}`],
            ["formatPointsDelta", formatPointsDelta(0.009)],
            ["formatTimeWib", formatTimeWib(SAMPLE_NOW)],
            ["formatDateLong", formatDateLong(SAMPLE_NOW)],
            ["formatDateShort", formatDateShort(SAMPLE_NOW)],
            ["formatDuration", formatDuration((2 * 60 + 53) * 60_000)],
          ]}
          rowKey={([name]) => name}
          columns={[
            { key: "fn", header: "Fungsi", cell: ([name]) => <code>{name}</code> },
            { key: "out", header: "Hasil", cell: ([, out]) => out },
          ]}
        />
      </Section>
    </AppShell>
  )
}
