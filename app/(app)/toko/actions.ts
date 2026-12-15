"use server"

import { refresh } from "next/cache"
import { redirect } from "next/navigation"

import {
  addStore,
  changeStoreRegion,
  createRegion,
  deactivateStore,
  renameRegion,
  updateStore,
} from "@/lib/monitoring/stores-admin"
import { appContext } from "@/lib/server/context"
import { formFailure, idField, textField, type FormState } from "@/lib/server/forms"
import { requireUser } from "@/lib/server/session"

export async function createRegionAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser()
  try {
    await createRegion(appContext(), actor, { name: textField(form, "name") })
  } catch (error) {
    return formFailure(error)
  }
  refresh()
  return { notice: "Wilayah ditambahkan." }
}

export async function renameRegionAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser()
  try {
    await renameRegion(appContext(), actor, idField(form, "regionId") ?? 0, { name: textField(form, "name") })
  } catch (error) {
    return formFailure(error)
  }
  redirect("/toko")
}

export async function addStoreAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser()
  let id: number
  try {
    ;({ id } = await addStore(appContext(), actor, {
      code: textField(form, "code"),
      name: textField(form, "name"),
      regionId: idField(form, "regionId") ?? 0,
      storeSystemUrl: textField(form, "storeSystemUrl"),
      accessToken: textField(form, "accessToken"),
    }))
  } catch (error) {
    return formFailure(error)
  }
  redirect(`/toko?toko=${id}&disimpan=1`)
}

export async function updateStoreAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser()
  const storeId = idField(form, "storeId") ?? 0
  const regionId = idField(form, "regionId")
  try {
    const ctx = appContext()
    await updateStore(ctx, actor, storeId, {
      name: textField(form, "name"),
      storeSystemUrl: textField(form, "storeSystemUrl"),
      accessToken: textField(form, "accessToken"),
    })
    if (regionId !== null && form.get("currentRegionId") !== String(regionId)) {
      await changeStoreRegion(ctx, actor, storeId, regionId)
    }
  } catch (error) {
    return formFailure(error)
  }
  refresh()
  return { notice: "Toko disimpan." }
}

export async function deactivateStoreAction(storeId: number): Promise<FormState> {
  const actor = await requireUser()
  try {
    await deactivateStore(appContext(), actor, storeId)
  } catch (error) {
    return formFailure(error)
  }
  refresh()
  return { notice: "Toko dinonaktifkan. Riwayatnya tetap ada di laporan." }
}
