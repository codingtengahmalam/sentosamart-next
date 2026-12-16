import { ChartLegend } from "@/components/widgets/chart-legend"
import { Panel, PanelFooter, PanelLink } from "@/components/widgets/panel"
import { ShareBars, type ShareRow } from "@/components/widgets/share-bar"
import { StatTiles } from "@/components/widgets/stat-tiles"
import { EmptyState } from "@/components/widgets/states"
import { formatNumber } from "@/lib/format"
import type { MemberCounts, MemberShare } from "@/lib/monitoring/members"

export const MEMBER_LEGEND = (
  <ChartLegend
    items={[
      { swatch: "brand", label: "Member" },
      { swatch: "track", label: "Non-member" },
    ]}
  />
)

/**
 * The Member Share bars: "Nasional" first for all-Store roles, then the
 * Regions; with one Region (picked, or a Regional Manager's) that Region
 * and its Stores. Rows without Net Sales are left out.
 */
export function memberShareRows(share: MemberShare, { byStore }: { byStore: boolean }): ShareRow[] {
  const rows: ShareRow[] = []
  if (share.national !== undefined && share.national !== null) {
    rows.push({ label: "Nasional", share: share.national, emphasis: true })
  }
  const regions = share.regions.filter((r) => r.share !== null)
  const stores = share.stores.filter((s) => s.share !== null)
  if (!byStore) {
    rows.push(...regions.map((r) => ({ label: r.name, share: r.share! })))
    return rows
  }
  if (share.regions.length === 1 && share.stores.length > 1) {
    rows.push(...regions.map((r) => ({ label: r.name, share: r.share!, emphasis: share.national === undefined })))
  }
  rows.push(...stores.sort((a, b) => b.share! - a.share!).map((s) => ({ label: s.name, share: s.share! })))
  return rows
}

export function MemberStatTiles({ totals }: { totals: MemberCounts }) {
  return (
    <StatTiles
      items={[
        { label: "Baru 30 hari", value: formatNumber(totals.newMembers) },
        { label: "Aktif 60 hari", value: formatNumber(totals.active) },
        { label: "Tidak aktif", value: formatNumber(totals.inactive) },
      ]}
    />
  )
}

/** Ringkasan's "Member vs non-member" panel (boards 01 and 13). */
export function MemberSummaryPanel({
  share,
  totals,
  byStore,
  className,
}: {
  share: MemberShare
  totals: MemberCounts
  byStore: boolean
  className?: string
}) {
  const rows = memberShareRows(share, { byStore })
  return (
    <Panel title="Member vs non-member" aside={MEMBER_LEGEND} className={className}>
      {rows.length > 0 ? (
        <ShareBars rows={rows} labelWidth={150} />
      ) : (
        <p className="text-sm text-content-secondary">Belum ada penjualan di periode ini.</p>
      )}
      {totals.total > 0 ? (
        <MemberStatTiles totals={totals} />
      ) : (
        <EmptyState title="Belum ada data member" description="Data member muncul setelah tarikan member pertama." />
      )}
      <PanelFooter>
        <PanelLink href="/member">Lihat member</PanelLink>
      </PanelFooter>
    </Panel>
  )
}
