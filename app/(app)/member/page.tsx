import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { MEMBER_LEGEND, memberShareRows } from "@/components/members/member-panels"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { KpiCard, KpiGrid } from "@/components/widgets/kpi-card"
import { LocationFilter } from "@/components/widgets/location-filter"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { SearchInput } from "@/components/widgets/search-input"
import { ShareBars } from "@/components/widgets/share-bar"
import { ExportButton } from "@/components/widgets/export-button"
import { EmptyState, LoadingState, NoResultsState } from "@/components/widgets/states"
import { Button } from "@/components/ui/button"
import { startOfBusinessDay, businessDayOf } from "@/lib/business-day"
import { formatBusinessDay, formatMoment, formatNumber, formatPercent, formatPhone } from "@/lib/format"
import {
  listInactiveMembers,
  memberShare,
  membersByHomeStore,
  type HomeStoreMembers,
  type InactiveMember,
} from "@/lib/monitoring/members"
import { lastPullAt } from "@/lib/monitoring/pulls"
import { liveStoresIn } from "@/lib/monitoring/scope"
import { placeLabel } from "@/lib/exports/labels"
import { appContext } from "@/lib/server/context"
import { locationParams, orNotFound } from "@/lib/server/location-params"
import { requireRole } from "@/lib/server/session"

export const metadata: Metadata = { title: "Member card · Sentosa Mart" }

/** Rows shown of the Inactive Member list; search narrows it. */
const LIST_LIMIT = 20

const percentOf = (part: number, total: number) => (total === 0 ? "–" : formatPercent(part / total))

/** A GET form, so searching works without client JavaScript and keeps the location filter. */
function SearchForm({ search, regionId, storeId }: { search: string; regionId?: number; storeId?: number }) {
  return (
    <form method="get" action="/member" role="search" className="flex items-center gap-2">
      {regionId !== undefined && <input type="hidden" name="wilayah" value={regionId} />}
      {storeId !== undefined && <input type="hidden" name="toko" value={storeId} />}
      <label htmlFor="cari-member" className="text-sm text-content-secondary">
        Cari
      </label>
      <SearchInput
        id="cari-member"
        name="cari"
        defaultValue={search}
        placeholder="Nama atau nomor HP"
        aria-label="Cari member tidak aktif"
        className="w-56"
      />
      <Button type="submit" variant="outline">
        Cari
      </Button>
    </form>
  )
}

function InactiveTable({ rows, total, search }: { rows: InactiveMember[]; total: number; search: string }) {
  return (
    <DataTable<InactiveMember>
      rows={rows}
      rowKey={(r) => r.cardNo}
      minWidth={720}
      count={total > rows.length ? { shown: rows.length, total, noun: "member" } : undefined}
      empty={
        search ? (
          <NoResultsState query={search} />
        ) : (
          <EmptyState title="Tidak ada member tidak aktif" description="Semua member beraktivitas dalam 60 hari terakhir." />
        )
      }
      columns={[
        { key: "name", header: "Nama", rowHeader: true, cell: (r) => r.name },
        { key: "phone", header: "Nomor HP", cell: (r) => <span className="tabular-nums">{formatPhone(r.phone)}</span> },
        { key: "store", header: "Toko terdaftar", cell: (r) => r.homeStoreName },
        {
          key: "last",
          header: "Aktivitas terakhir",
          cell: (r) =>
            r.lastPurchase ? (
              formatBusinessDay(r.lastActivity)
            ) : (
              <CellTitle title={formatBusinessDay(r.lastActivity)} meta="bergabung, belum belanja" />
            ),
        },
        { key: "days", header: "Hari tanpa aktivitas", align: "right", cell: (r) => formatNumber(r.daysInactive) },
      ]}
    />
  )
}

async function MemberContent({ searchParams }: { searchParams: PageProps<"/member">["searchParams"] }) {
  const user = await requireRole("bi_lead", "bi_analyst", "regional_manager", "store_manager")
  const params = await searchParams
  const location = locationParams(params)
  const search = typeof params.cari === "string" ? params.cari.trim().slice(0, 100) : ""
  await connection()
  const now = new Date()
  const ctx = appContext()
  const filter = { ...location, now }
  const today = { start: startOfBusinessDay(businessDayOf(now)), end: now }

  const [counts, share, inactive, live, lastPull] = await orNotFound(
    Promise.all([
      membersByHomeStore(ctx, user, filter),
      memberShare(ctx, user, { ...location, range: today }),
      listInactiveMembers(ctx, user, { ...filter, search }, { limit: LIST_LIMIT }),
      liveStoresIn(ctx, user, {}),
      lastPullAt(ctx, user, "members"),
    ]),
  )
  const regions = [...new Map(live.map((s) => [s.regionId, { id: s.regionId, name: s.regionName }])).values()]
  const { totals } = counts
  const sharesByStore = new Map(share.stores.map((s) => [s.id, s.share]))
  const byStore = location.regionId !== undefined || location.storeId !== undefined || user.scope.kind !== "all"
  const shareRows = memberShareRows(share, { byStore })
  const storeRows = [...counts.rows].sort((a, b) => b.active - a.active || a.storeName.localeCompare(b.storeName))
  const place = placeLabel(live, location)
  const storesWithMembers = counts.rows.filter((r) => r.total > 0).length

  return (
    <>
      <PageHeader
        title="Member card"
        description={lastPull ? `Tarikan member terakhir ${formatMoment(lastPull, now)} WIB` : "Belum ada tarikan member"}
        actions={
          <LocationFilter
            regions={regions}
            stores={live.map((s) => ({ id: s.id, name: s.name, regionId: s.regionId }))}
            regionId={location.regionId}
            storeId={location.storeId}
          />
        }
      />
      <KpiGrid min={210}>
        <KpiCard
          label="Total member"
          value={formatNumber(totals.total)}
          caption={<span className="text-content-secondary">terdaftar di {formatNumber(storesWithMembers)} toko</span>}
        />
        <KpiCard
          label="Member baru"
          value={formatNumber(totals.newMembers)}
          caption={<span className="text-content-secondary">bergabung dalam 30 hari terakhir</span>}
        />
        <KpiCard
          label="Member aktif"
          value={formatNumber(totals.active)}
          tone="brand"
          caption={
            <span className="text-content-secondary">
              aktivitas dalam 60 hari terakhir ({percentOf(totals.active, totals.total)})
            </span>
          }
        />
        <KpiCard
          label="Member tidak aktif"
          value={formatNumber(totals.inactive)}
          tone="warning"
          caption={
            <span className="text-content-secondary">
              tanpa aktivitas lebih dari 60 hari ({percentOf(totals.inactive, totals.total)})
            </span>
          }
        />
      </KpiGrid>
      <p className="-mt-1 text-xs text-content-tertiary">
        Member baru dihitung terpisah dari aktif dan tidak aktif. Aktivitas terakhir adalah belanja terakhir di toko mana pun,
        atau tanggal bergabung bila lebih baru.
      </p>

      <div className="flex flex-wrap items-stretch gap-3">
        <Panel title="Porsi penjualan member, hari ini" aside={MEMBER_LEGEND} className="flex-[1_1_420px]">
          {shareRows.length > 0 ? (
            <ShareBars rows={shareRows} labelWidth={170} />
          ) : (
            <EmptyState title="Belum ada penjualan hari ini" />
          )}
        </Panel>
        <Panel
          title="Member per toko"
          className="flex-[1_1_480px]"
          aside={
            <ExportButton
              table="member-per-toko"
              title="Ekspor member per toko"
              scope={place}
              params={{ wilayah: location.regionId, toko: location.storeId }}
            />
          }
        >
          <DataTable<HomeStoreMembers>
            rows={storeRows}
            rowKey={(r) => String(r.storeId)}
            minWidth={460}
            empty={<EmptyState title="Belum ada toko" />}
            columns={[
              {
                key: "store",
                header: "Toko",
                rowHeader: true,
                cell: (r) => <CellTitle title={r.storeName} meta={user.scope.kind === "all" ? r.regionName : undefined} />,
              },
              { key: "new", header: "Baru", align: "right", cell: (r) => formatNumber(r.newMembers) },
              { key: "active", header: "Aktif", align: "right", cell: (r) => formatNumber(r.active) },
              { key: "inactive", header: "Tidak aktif", align: "right", cell: (r) => formatNumber(r.inactive) },
              {
                key: "share",
                header: "Porsi member",
                align: "right",
                cell: (r) => {
                  const value = sharesByStore.get(r.storeId)
                  return value === null || value === undefined ? <span className="text-content-tertiary">–</span> : formatPercent(value)
                },
              },
            ]}
          />
        </Panel>
      </div>

      <Panel
        title="Member yang tidak aktif lebih dari 60 hari"
        description={`${formatNumber(inactive.total)} member${search ? ` cocok dengan "${search}"` : ""}`}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <SearchForm search={search} regionId={location.regionId} storeId={location.storeId} />
            <ExportButton
              table="member-tidak-aktif"
              title="Ekspor member tidak aktif"
              scope={search ? `${place} · cocok dengan "${search}"` : place}
              params={{ wilayah: location.regionId, toko: location.storeId, cari: search }}
              rowCount={inactive.total}
            />
          </div>
        }
      >
        <InactiveTable rows={inactive.rows} total={inactive.total} search={search} />
      </Panel>
    </>
  )
}

export default function MemberPage(props: PageProps<"/member">) {
  return (
    <Suspense fallback={<LoadingState cards={4} />}>
      <MemberContent searchParams={props.searchParams} />
    </Suspense>
  )
}
