import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { buttonVariants } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { PageHeader } from "@/components/widgets/page-header"
import { Panel } from "@/components/widgets/panel"
import { LoadingState } from "@/components/widgets/states"
import { StatusPill } from "@/components/widgets/status-pill"
import { formatDateShort, formatTime } from "@/lib/format"
import { listRegionsWithStores } from "@/lib/monitoring/locations"
import { listUsers, type UserSummary } from "@/lib/monitoring/users"
import { ROLE_LABELS } from "@/lib/roles"
import { appContext } from "@/lib/server/context"
import { requireRole } from "@/lib/server/session"

import { CreateUserPanel, EditUserPanel } from "./user-panels"

export const metadata: Metadata = { title: "Pengguna · Sentosa Mart" }

function lastVisit(at: Date | null) {
  if (!at) return <span className="text-content-tertiary">Belum pernah</span>
  return `${formatDateShort(at)}, ${formatTime(at)}`
}

async function UsersContent({ searchParams }: { searchParams: PageProps<"/pengguna">["searchParams"] }) {
  const actor = await requireRole("admin")
  const params = await searchParams
  const ctx = appContext()
  const [users, regions] = await Promise.all([listUsers(ctx, actor), listRegionsWithStores(ctx, actor)])

  const selectedId = typeof params.user === "string" ? params.user : undefined
  const selected = selectedId ? users.find((u) => u.id === selectedId) : undefined
  if (selectedId && !selected) notFound()
  const creating = params.baru === "1" || !selected

  const regionOptions = regions.map((r) => ({
    id: r.id,
    name: r.name,
    stores: r.stores.filter((s) => s.status !== "deactivated"),
  }))

  return (
    <>
      <PageHeader
        title="Pengguna"
        description="Role dan permission"
        actions={
          <Link href="/pengguna?baru=1" className={buttonVariants({ variant: "secondary" })}>
            + Tambah user
          </Link>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
        <Panel
          title="User dengan akses"
          aside={<span className="text-xs text-content-tertiary">{users.length} user</span>}
        >
          <DataTable<UserSummary>
            rows={users}
            rowKey={(u) => u.id}
            rowHref={(u) => `/pengguna?user=${u.id}`}
            rowLabel={(u) => `Atur ${u.name}`}
            selectedKey={selected?.id}
            minWidth={720}
            columns={[
              {
                key: "name",
                header: "Nama",
                rowHeader: true,
                cell: (u) => <CellTitle title={u.name} meta={u.email} />,
              },
              { key: "role", header: "Peran", cell: (u) => ROLE_LABELS[u.role] },
              { key: "scope", header: "Cakupan", cell: (u) => u.scope.label },
              { key: "visit", header: "Kunjungan terakhir", cell: (u) => lastVisit(u.lastVisitAt) },
              {
                key: "status",
                header: "Status",
                cell: (u) =>
                  u.disabled ? (
                    <StatusPill tone="negative">Dicabut</StatusPill>
                  ) : (
                    <span className="font-medium text-brand underline underline-offset-3">Atur</span>
                  ),
              },
            ]}
          />
        </Panel>
        {creating ? (
          <CreateUserPanel regions={regionOptions} />
        ) : (
          <EditUserPanel
            key={selected!.id}
            user={{
              id: selected!.id,
              name: selected!.name,
              email: selected!.email,
              role: selected!.role,
              regionId: selected!.scope.kind === "region" ? selected!.scope.regionId : null,
              storeId: selected!.scope.kind === "store" ? selected!.scope.storeId : null,
              disabled: selected!.disabled,
            }}
            regions={regionOptions}
            isSelf={selected!.id === actor.id}
            initialNotice={
              params.diundang === "1"
                ? { notice: "User dibuat. Email atur kata sandi sudah dikirim." }
                : params.emailGagal === "1"
                  ? { error: "User dibuat, tetapi email gagal dikirim. Kirim ulang di bawah." }
                  : undefined
            }
          />
        )}
      </div>
    </>
  )
}

export default function PenggunaPage(props: PageProps<"/pengguna">) {
  return (
    <Suspense fallback={<LoadingState cards={2} />}>
      <UsersContent searchParams={props.searchParams} />
    </Suspense>
  )
}
