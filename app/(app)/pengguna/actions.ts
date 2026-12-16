"use server"

import { refresh } from "next/cache"
import { redirect } from "next/navigation"

import { NotFoundError, ValidationError } from "@/lib/monitoring/errors"
import {
  changeUserAccess,
  createUser,
  disableUser,
  enableUser,
  resendSetPasswordEmail,
} from "@/lib/monitoring/users"
import { ROLES, type Role } from "@/lib/roles"
import { appContext } from "@/lib/server/context"
import { formFailure, idField, textField, type FormState } from "@/lib/server/forms"
import { requireUser } from "@/lib/server/session"

export type UserFormState = FormState

function accessFrom(form: FormData) {
  const role = textField(form, "role")
  if (!ROLES.includes(role as Role)) throw new ValidationError("Pilih peran", "role")
  return { role: role as Role, regionId: idField(form, "regionId"), storeId: idField(form, "storeId") }
}

function failure(error: unknown): UserFormState {
  return error instanceof NotFoundError ? { error: "User tidak ditemukan." } : formFailure(error)
}

export async function createUserAction(_previous: UserFormState, form: FormData): Promise<UserFormState> {
  const actor = await requireUser()
  let created
  try {
    created = await createUser(appContext(), actor, {
      name: textField(form, "name"),
      email: textField(form, "email"),
      ...accessFrom(form),
    })
  } catch (error) {
    return failure(error)
  }
  redirect(`/pengguna?user=${created.id}${created.setPasswordEmailSent ? "&diundang=1" : "&emailGagal=1"}`)
}

export async function saveUserAccessAction(_previous: UserFormState, form: FormData): Promise<UserFormState> {
  const actor = await requireUser()
  try {
    await changeUserAccess(appContext(), actor, textField(form, "userId"), accessFrom(form))
  } catch (error) {
    return failure(error)
  }
  refresh()
  return { notice: "Peran dan cakupan disimpan." }
}

export async function disableUserAction(userId: string): Promise<UserFormState> {
  const actor = await requireUser()
  try {
    await disableUser(appContext(), actor, userId)
  } catch (error) {
    return failure(error)
  }
  refresh()
  return { notice: "Akses dicabut. User ini tidak bisa masuk lagi." }
}

export async function enableUserAction(userId: string): Promise<UserFormState> {
  const actor = await requireUser()
  try {
    await enableUser(appContext(), actor, userId)
  } catch (error) {
    return failure(error)
  }
  refresh()
  return { notice: "Akses dipulihkan." }
}

export async function resendSetPasswordAction(userId: string): Promise<UserFormState> {
  const actor = await requireUser()
  try {
    await resendSetPasswordEmail(appContext(), actor, userId)
  } catch (error) {
    if (error instanceof ValidationError || error instanceof NotFoundError) return failure(error)
    return { error: "Email gagal dikirim. Coba lagi sebentar lagi." }
  }
  return { notice: "Email atur kata sandi dikirim ulang." }
}
