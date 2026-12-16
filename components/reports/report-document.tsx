import { Circle, Document, Page, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer"
import type { ReactNode } from "react"

import {
  deltaDirection,
  formatBusinessDay,
  formatDateShort,
  formatDayRange,
  formatDelta,
  formatNumber,
  formatPercent,
  formatRupiah,
  formatRupiahShort,
  formatTimeWib,
} from "@/lib/format"
import type { ReportData, ReportProduct } from "@/lib/monitoring/reports"

// Colours of app/globals.css; react-pdf cannot read CSS variables.
const color = {
  brand: "#0f5c6b",
  logoAccent: "#f2a900",
  page: "#f8f8f7",
  stroke: "#e5e5e5",
  content: "#1f1f1f",
  contentSecondary: "#525252",
  contentTertiary: "#6b6b6b",
  positive: "#1b561a",
  negative: "#b00909",
  warning: "#855f00",
  warningBg: "#fff9eb",
  warningSolid: "#eebb04",
}

const s = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 48,
    paddingHorizontal: 34,
    fontFamily: "Inter",
    fontSize: 9.5,
    color: color.content,
  },
  // Line height here, not on the page, where it drops the absolute footer. With
  // the font size beside it, as react-pdf resolves it against this view's size.
  stack: { flexDirection: "column", gap: 14, fontSize: 9.5, lineHeight: 1.45 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 18,
    paddingBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: color.brand,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 9 },
  title: { fontSize: 15, fontWeight: 600, lineHeight: 1.3 },
  secondary: { color: color.contentSecondary },
  meta: { flexDirection: "column", gap: 1, fontSize: 9 },
  metaRow: { flexDirection: "row", gap: 12 },
  metaLabel: { width: 42, color: color.contentSecondary },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: color.warningSolid,
    borderRadius: 6,
    backgroundColor: color.warningBg,
  },
  kpis: { flexDirection: "row", gap: 8 },
  kpi: {
    flex: 1,
    flexDirection: "column",
    gap: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: color.stroke,
    borderRadius: 6,
  },
  kpiValue: { fontSize: 15, fontWeight: 600, lineHeight: 1.3 },
  kpiNote: { fontSize: 8, color: color.contentSecondary },
  sectionTitle: { fontWeight: 600, marginBottom: 5 },
  columns: { flexDirection: "row", gap: 12 },
  column: { flex: 1 },
  empty: {
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRadius: 6,
    backgroundColor: color.page,
    color: color.contentSecondary,
  },
  headRow: { flexDirection: "row", backgroundColor: color.page, color: color.contentSecondary, fontWeight: 500 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: color.stroke },
  cell: { paddingVertical: 4, paddingHorizontal: 7 },
  compact: { fontSize: 8.5 },
  numeric: { textAlign: "right" },
  medium: { fontWeight: 500 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 34,
    right: 34,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: "#737373",
  },
})

/**
 * The PDF Report (board 11), A4 portrait, drawn with react-pdf. Every page
 * carries the footer with its page number.
 */
export function ReportDocument({ data }: { data: ReportData }) {
  const { sales, range } = data
  const nonMemberShare = sales.memberShare === null ? null : 1 - sales.memberShare
  return (
    <Document title={`Laporan monitoring – ${data.scope.label}`} author="Sentosa Mart" language="id">
      <Page size="A4" style={s.page}>
        <View style={s.stack}>
          <View style={s.header}>
            <View style={s.brand}>
              <LogoMark />
              <View>
                <Text style={s.title}>Laporan monitoring</Text>
                <Text style={s.secondary}>Sentosa Mart</Text>
              </View>
            </View>
            <View style={s.meta}>
              <Meta label="Cakupan">
                <Text style={s.medium}>{data.scope.label}</Text>
              </Meta>
              <Meta label="Periode">
                <Text style={s.medium}>{formatDayRange(range.from, range.to)}</Text>
              </Meta>
              <Meta label="Dibuat">
                <Text>
                  {formatDateShort(data.generatedAt)}, {formatTimeWib(data.generatedAt)}, {data.generatedBy}
                </Text>
              </Meta>
            </View>
          </View>

          {data.lateNow > 0 && (
            <View style={s.warning} wrap={false}>
              <WarningIcon />
              <Text style={{ flex: 1 }}>
                {data.lateNow} toko datanya telat saat laporan dibuat. Angka{" "}
                {formatDayRange(range.to, range.to).replace(/ \d{4}$/, "")} belum lengkap.
              </Text>
            </View>
          )}

          <View style={s.kpis} wrap={false}>
            <Kpi label="Total penjualan" value={formatRupiahShort(sales.netSales)}>
              {sales.change === null ? (
                "Tidak ada pembanding"
              ) : (
                <>
                  <Delta change={sales.change} />{" "}
                  dari {formatDayRange(data.previousRange.from, data.previousRange.to, { short: true })}
                </>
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
          </View>

          {data.breakdown && (
            <Section title={data.breakdown.level === "region" ? "Penjualan per wilayah" : "Penjualan per toko"}>
              <Table
                head={[
                  { label: data.breakdown.level === "region" ? "Wilayah" : "Toko", flex: 2 },
                  ...(data.breakdown.level === "region" ? [{ label: "Toko", numeric: true }] : []),
                  { label: "Penjualan", numeric: true, flex: 1.4 },
                  { label: "Porsi", numeric: true },
                  { label: "vs periode lalu", numeric: true },
                ]}
                rows={data.breakdown.rows.map((r) => [
                  <Text key="n" style={s.medium}>{r.name}</Text>,
                  ...(data.breakdown!.level === "region" ? [formatNumber(r.storeCount)] : []),
                  formatRupiah(r.netSales),
                  r.share === null ? "–" : formatPercent(r.share),
                  r.change === null ? "–" : <Delta key="d" change={r.change} />,
                ])}
              />
            </Section>
          )}

          <View style={s.columns}>
            <View style={s.column}>
              <Section title="10 produk terlaris">
                <ProductTable products={data.topProducts} empty="Belum ada penjualan di periode ini." />
              </Section>
            </View>
            <View style={s.column}>
              <Section title="10 produk paling sepi">
                <ProductTable products={data.slowestProducts} empty="Belum ada produk yang dijual di periode ini." />
              </Section>
            </View>
          </View>

          <Section title="Produk hampir kedaluwarsa (≤ 7 hari, stok saat laporan dibuat)">
            {data.expiringSoon.length === 0 ? (
              <Empty>Tidak ada batch yang kedaluwarsa dalam 7 hari.</Empty>
            ) : (
              <Table
                compact
                head={[
                  { label: "Produk", flex: 2.4 },
                  { label: "Batch", numeric: true },
                  { label: "Jumlah", numeric: true },
                  { label: "Toko", numeric: true },
                  { label: "Kedaluwarsa terdekat", numeric: true, flex: 1.6 },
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
                head={[{ label: "Toko", flex: 2 }, { label: "Wilayah", flex: 2 }, { label: "Kali telat", numeric: true }]}
                rows={data.lateStores.map((st) => [
                  <Text key="n" style={s.medium}>{st.name}</Text>,
                  st.regionName,
                  formatNumber(st.latePeriods),
                ])}
              />
            )}
          </Section>
        </View>

        <View style={s.footer} fixed>
          <Text>Dibuat otomatis oleh modul monitoring Sentosa Mart</Text>
          <Text render={({ pageNumber, totalPages }) => `Halaman ${pageNumber} dari ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaLabel}>{label}</Text>
      {children}
    </View>
  )
}

function Kpi({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <View style={s.kpi}>
      <Text style={s.secondary}>{label}</Text>
      <Text style={s.kpiValue}>{value}</Text>
      <Text style={s.kpiNote}>{children}</Text>
    </View>
  )
}

/** `▲ 3,1%` green, `▼ 24,0%` red, as DeltaText in the app. */
function Delta({ change }: { change: number }) {
  const direction = deltaDirection(change)
  const tint = direction === "up" ? color.positive : direction === "down" ? color.negative : color.contentSecondary
  return <Text style={{ color: tint, fontWeight: 500 }}>{formatDelta(change)}</Text>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text style={s.sectionTitle} minPresenceAhead={40}>
        {title}
      </Text>
      {children}
    </View>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <Text style={s.empty}>{children}</Text>
}

type Head = { label: string; numeric?: boolean; flex?: number }

function Table({ head, rows, compact = false }: { head: Head[]; rows: ReactNode[][]; compact?: boolean }) {
  const cell = (i: number) => [s.cell, { flex: head[i].flex ?? 1 }, ...(head[i].numeric ? [s.numeric] : [])]
  return (
    <View style={compact ? s.compact : undefined}>
      <View style={s.headRow} fixed>
        {head.map((h, i) => (
          <Text key={i} style={cell(i)}>
            {h.label}
          </Text>
        ))}
      </View>
      {rows.map((cells, r) => (
        <View key={r} style={s.row} wrap={false}>
          {cells.map((value, i) => (
            <View key={i} style={cell(i)}>
              {typeof value === "string" ? <Text>{value}</Text> : value}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function ProductTable({ products, empty }: { products: ReportProduct[]; empty: string }) {
  if (products.length === 0) return <Empty>{empty}</Empty>
  return (
    <Table
      compact
      head={[{ label: "Produk", flex: 2 }, { label: "Penjualan", numeric: true, flex: 1.3 }]}
      rows={products.map((p) => [p.name, formatRupiah(p.netSales)])}
    />
  )
}

/** LogoMark (components/shell/logo.tsx) redrawn for react-pdf. */
function LogoMark() {
  return (
    <Svg viewBox="0 0 48 48" style={{ width: 30, height: 30 }}>
      <Rect width={48} height={48} rx={24} fill={color.brand} />
      <Path
        d="M31 15.5c-1.6-1.6-4-2.5-7-2.5-4.4 0-7.5 2.4-7.5 5.8 0 7.4 15 4.2 15 11.4 0 3.6-3.3 5.8-7.8 5.8-3.2 0-5.9-1-7.7-2.8"
        fill="none"
        stroke="#ffffff"
        strokeWidth={3.4}
        strokeLinecap="round"
      />
      <Circle cx={33.5} cy={14} r={2.6} fill={color.logoAccent} />
    </Svg>
  )
}

/** Lucide's triangle-alert. */
function WarningIcon() {
  return (
    <Svg viewBox="0 0 24 24" style={{ width: 11, height: 11 }}>
      <Path
        d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
        fill="none"
        stroke={color.warning}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M12 9v4M12 17h.01" fill="none" stroke={color.warning} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  )
}
