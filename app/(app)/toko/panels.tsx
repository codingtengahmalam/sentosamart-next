"use client"

import Link from "next/link"
import { useActionState, useState, useTransition } from "react"

import { FormMessage } from "@/components/forms/form-message"
import { TextField } from "@/components/forms/text-field"
import { Button, buttonVariants } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/widgets/confirm-dialog"
import { Panel } from "@/components/widgets/panel"
import { SelectField, type SelectOption } from "@/components/widgets/select-field"
import { StatusPill } from "@/components/widgets/status-pill"
import type { FormState } from "@/lib/server/forms"

import {
  addStoreAction,
  createRegionAction,
  deactivateStoreAction,
  renameRegionAction,
  updateStoreAction,
} from "./actions"

const TOKEN_HINT = "Token tidak ditampilkan lagi setelah disimpan."

export function AddStorePanel({ regions }: { regions: SelectOption[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addStoreAction, {})
  if (regions.length === 0) {
    return (
      <Panel title="Tambah toko">
        <p className="text-content-secondary">Buat wilayah dulu di bawah; setiap toko masuk satu wilayah.</p>
      </Panel>
    )
  }
  return (
    <Panel title="Tambah toko" description="Toko baru berstatus “Toko baru” sampai tarikan data pertamanya berhasil.">
      <form action={action} className="flex flex-col gap-4">
        <FormMessage state={state} />
        <TextField label="Nama toko" name="name" required invalid={state.field === "name"} />
        <TextField
          label="Kode toko"
          name="code"
          required
          placeholder="JKT-13"
          className="uppercase"
          hint="Huruf besar, angka dan tanda hubung. Tidak bisa diubah."
          invalid={state.field === "code"}
        />
        <SelectField
          label="Wilayah"
          name="regionId"
          triggerClassName="w-full"
          defaultValue={regions[0].value}
          options={regions}
        />
        <TextField
          label="Alamat sistem toko"
          name="storeSystemUrl"
          type="url"
          required
          placeholder="https://toko.example/api"
          invalid={state.field === "storeSystemUrl"}
        />
        <TextField
          label="Token akses"
          name="accessToken"
          type="password"
          autoComplete="off"
          required
          hint={TOKEN_HINT}
          invalid={state.field === "accessToken"}
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Menyimpan…" : "Tambah toko"}
          </Button>
          <Link href="/toko" className={buttonVariants({ variant: "outline" })}>
            Batal
          </Link>
        </div>
      </form>
    </Panel>
  )
}

export type EditableStore = {
  id: number
  code: string
  name: string
  regionId: number
  regionName: string
  status: "not_connected" | "connected" | "deactivated"
  statusLabel: string
  statusTone: "info" | "positive" | "neutral"
  storeSystemUrl: string
  canChangeRegion: boolean
}

export function EditStorePanel({
  store,
  regions,
  initialNotice,
}: {
  store: EditableStore
  regions: SelectOption[]
  initialNotice?: FormState
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateStoreAction, initialNotice ?? {})
  const [deactivateState, setDeactivateState] = useState<FormState>({})
  const [busy, startTransition] = useTransition()
  const shown = deactivateState.error || deactivateState.notice ? deactivateState : state

  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-lg border border-stroke bg-surface p-5">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-base leading-6 font-semibold">{store.name}</h2>
          <span className="text-xs leading-4 text-content-tertiary">{store.code}</span>
        </div>
        <StatusPill tone={store.statusTone} className="ml-auto">
          {store.statusLabel}
        </StatusPill>
      </div>
      <FormMessage state={shown} />
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="storeId" value={store.id} />
        <input type="hidden" name="currentRegionId" value={store.regionId} />
        <TextField
          label="Nama toko"
          name="name"
          required
          defaultValue={store.name}
          invalid={state.field === "name"}
        />
        {store.canChangeRegion ? (
          <SelectField
            label="Wilayah"
            name="regionId"
            triggerClassName="w-full"
            defaultValue={String(store.regionId)}
            options={regions}
          />
        ) : (
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">Wilayah</span>
            <span className="text-content-secondary">
              {store.regionName}
              <span className="text-content-tertiary"> · terkunci setelah tarikan data pertama</span>
            </span>
          </div>
        )}
        <TextField
          label="Alamat sistem toko"
          name="storeSystemUrl"
          type="url"
          required
          defaultValue={store.storeSystemUrl}
          invalid={state.field === "storeSystemUrl"}
        />
        <TextField
          label="Token akses baru"
          name="accessToken"
          type="password"
          autoComplete="off"
          placeholder="Kosongkan untuk tetap memakai token lama"
          hint={TOKEN_HINT}
          invalid={state.field === "accessToken"}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || busy}>
            {pending ? "Menyimpan…" : "Simpan"}
          </Button>
          {store.status !== "deactivated" && (
            <ConfirmDialog
              trigger={
                <Button type="button" variant="destructive-outline" disabled={busy}>
                  Nonaktifkan toko
                </Button>
              }
              title={`Nonaktifkan ${store.name}?`}
              description="Toko yang tutup tidak ditarik datanya lagi, tidak mengirim alert, dan keluar dari persentase toko terhubung. Riwayatnya tetap ada di laporan."
              confirmLabel="Nonaktifkan"
              destructive
              onConfirm={() =>
                startTransition(async () => setDeactivateState(await deactivateStoreAction(store.id)))
              }
            />
          )}
        </div>
      </form>
    </section>
  )
}

export function RegionsPanel({
  regions,
  renaming,
}: {
  regions: { id: number; name: string; storeCount: number }[]
  renaming?: { id: number; name: string }
}) {
  const [createState, create, creating] = useActionState<FormState, FormData>(createRegionAction, {})
  const [renameState, rename, saving] = useActionState<FormState, FormData>(renameRegionAction, {})

  return (
    <Panel title="Wilayah" aside={<span className="text-xs text-content-tertiary">{regions.length} wilayah</span>}>
      {regions.length > 0 && (
        <ul className="flex flex-col">
          {regions.map((region) =>
            renaming?.id === region.id ? (
              <li key={region.id} className="border-t border-stroke py-3 first:border-t-0 first:pt-0">
                <form action={rename} className="flex flex-col gap-3">
                  <FormMessage state={renameState} />
                  <input type="hidden" name="regionId" value={region.id} />
                  <TextField
                    label="Nama wilayah"
                    name="name"
                    required
                    defaultValue={region.name}
                    invalid={renameState.field === "name"}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={saving}>
                      {saving ? "Menyimpan…" : "Simpan"}
                    </Button>
                    <Link href="/toko" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      Batal
                    </Link>
                  </div>
                </form>
              </li>
            ) : (
              <li
                key={region.id}
                className="flex items-center justify-between gap-3 border-t border-stroke py-3 first:border-t-0 first:pt-0"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="font-semibold">{region.name}</span>
                  <span className="text-xs leading-4 text-content-tertiary">{region.storeCount} toko</span>
                </div>
                <Link
                  href={`/toko?wilayah=${region.id}`}
                  className="font-medium text-brand underline underline-offset-3"
                  aria-label={`Ganti nama ${region.name}`}
                >
                  Ganti nama
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
      <form action={create} className="flex flex-col gap-3 border-t border-stroke pt-4">
        <FormMessage state={createState} />
        <TextField
          label="Wilayah baru"
          name="name"
          id="new-region-name"
          required
          placeholder="Bali"
          invalid={createState.field === "name"}
        />
        <Button type="submit" variant="outline" className="self-start" disabled={creating}>
          {creating ? "Menambah…" : "Tambah wilayah"}
        </Button>
      </form>
    </Panel>
  )
}
