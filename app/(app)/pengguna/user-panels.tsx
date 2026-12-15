"use client"

import { useActionState, useState, useTransition } from "react"

import { initials } from "@/components/shell/topbar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ConfirmDialog } from "@/components/widgets/confirm-dialog"
import { InlineBanner } from "@/components/widgets/inline-banner"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import { StatusPill } from "@/components/widgets/status-pill"
import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles"

import {
  createUserAction,
  disableUserAction,
  enableUserAction,
  resendSetPasswordAction,
  saveUserAccessAction,
  type UserFormState,
} from "./actions"

export type RegionOption = {
  id: number
  name: string
  stores: { id: number; code: string; name: string }[]
}

export type EditableUser = {
  id: string
  name: string
  email: string
  role: Role
  regionId: number | null
  storeId: number | null
  disabled: boolean
}

const SCOPE_OF_ROLE: Record<Role, "all" | "region" | "store"> = {
  admin: "all",
  bi_lead: "all",
  bi_analyst: "all",
  regional_manager: "region",
  store_manager: "store",
}

const SCOPE_LABEL = { all: "Semua lokasi", region: "Satu wilayah", store: "Satu toko" } as const

function FormMessage({ state }: { state: UserFormState }) {
  if (state.error) return <InlineBanner tone="negative" icon={null} title={state.error} />
  if (state.notice) return <InlineBanner tone="positive" icon={null} title={state.notice} />
  return null
}

/** Role select; the role decides the scope, so only a Region or Store is picked. */
function AccessFields({
  regions,
  initial,
}: {
  regions: RegionOption[]
  initial: { role: Role; regionId: number | null; storeId: number | null }
}) {
  const [role, setRole] = useState<Role>(initial.role)
  const [regionId, setRegionId] = useState(String(initial.regionId ?? regions[0]?.id ?? ""))
  const stores = regions.flatMap((r) => r.stores.map((s) => ({ ...s, regionName: r.name })))
  const [storeId, setStoreId] = useState(String(initial.storeId ?? stores[0]?.id ?? ""))
  const scope = SCOPE_OF_ROLE[role]
  const totalStores = stores.length
  const region = regions.find((r) => String(r.id) === regionId)
  const store = stores.find((s) => String(s.id) === storeId)

  return (
    <>
      <SelectField
        label="Peran"
        name="role"
        triggerClassName="w-full"
        value={role}
        onValueChange={(next) => setRole(next as Role)}
        options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
      />
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">Cakupan lokasi</span>
          <span className="text-content-secondary">
            {SCOPE_LABEL[scope]}
            <span className="text-content-tertiary"> · mengikuti peran</span>
          </span>
        </div>
        {scope === "region" && (
          <SelectField
            label="Wilayah"
            name="regionId"
            triggerClassName="w-full"
            value={regionId}
            onValueChange={setRegionId}
            options={regions.map((r) => ({ value: String(r.id), label: r.name }))}
          />
        )}
        {scope === "store" && (
          <SelectField
            label="Toko"
            name="storeId"
            triggerClassName="w-full"
            value={storeId}
            onValueChange={setStoreId}
            options={stores.map((s) => ({ value: String(s.id), label: `${s.name} (${s.regionName})` }))}
          />
        )}
      </div>
      <div className="flex flex-col gap-1 rounded-lg bg-page px-3.5 py-3">
        <span className="font-semibold">Yang bisa dilihat</span>
        <span className="text-content-secondary">
          {scope === "all" && `Semua toko (${totalStores} toko).`}
          {scope === "region" &&
            (region ? `${region.stores.length} toko di ${region.name}.` : "Pilih wilayah.")}
          {scope === "store" && (store ? `1 toko: ${store.name}.` : "Pilih toko.")}
        </span>
      </div>
    </>
  )
}

export function CreateUserPanel({ regions }: { regions: RegionOption[] }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createUserAction, {})
  return (
    <Panel title="Tambah user" description="User menerima email untuk mengatur kata sandinya sendiri.">
      <form action={action} className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">Nama</Label>
          <Input id="name" name="name" required aria-invalid={state.field === "name" || undefined} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            aria-invalid={state.field === "email" || undefined}
          />
        </div>
        <AccessFields regions={regions} initial={{ role: "bi_analyst", regionId: null, storeId: null }} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Membuat…" : "Buat user dan kirim email"}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

export function EditUserPanel({
  user,
  regions,
  isSelf,
  initialNotice,
}: {
  user: EditableUser
  regions: RegionOption[]
  isSelf: boolean
  initialNotice?: UserFormState
}) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(saveUserAccessAction, {})
  const [actionState, setActionState] = useState<UserFormState>(initialNotice ?? {})
  const [busy, startTransition] = useTransition()
  const run = (task: () => Promise<UserFormState>) =>
    startTransition(async () => setActionState(await task()))
  const shown = state.error || state.notice ? state : actionState

  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-lg border border-stroke bg-surface p-5">
      <div className="flex items-center gap-3">
        <div
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-sm font-semibold text-brand"
        >
          {initials(user.name)}
        </div>
        <div className="flex min-w-0 flex-col">
          <h2 className="text-base leading-6 font-semibold">{user.name}</h2>
          <span className="truncate text-xs leading-4 text-content-tertiary">{user.email}</span>
        </div>
        <div className="ml-auto">
          {user.disabled ? (
            <StatusPill tone="negative">Akses dicabut</StatusPill>
          ) : (
            <StatusPill tone="positive">Aktif</StatusPill>
          )}
        </div>
      </div>
      <FormMessage state={shown} />
      <form action={action} className="flex flex-col gap-4" key={`${user.id}-${user.role}`}>
        <input type="hidden" name="userId" value={user.id} />
        <AccessFields regions={regions} initial={user} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || busy}>
            {pending ? "Menyimpan…" : "Simpan"}
          </Button>
          {!isSelf &&
            (user.disabled ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => enableUserAction(user.id))}
              >
                Pulihkan akses
              </Button>
            ) : (
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="destructive-outline" disabled={busy}>
                    Cabut akses
                  </Button>
                }
                title={`Cabut akses ${user.name}?`}
                description="User ini langsung keluar dan tidak bisa masuk lagi. Datanya tetap tersimpan, dan aksesnya bisa dipulihkan."
                confirmLabel="Cabut akses"
                destructive
                onConfirm={() => run(() => disableUserAction(user.id))}
              />
            ))}
        </div>
      </form>
      {!user.disabled && (
        <Button
          type="button"
          variant="link"
          className="self-start"
          disabled={busy}
          onClick={() => run(() => resendSetPasswordAction(user.id))}
        >
          Kirim ulang email atur kata sandi
        </Button>
      )}
    </section>
  )
}
