"use server"

import { redirect } from "next/navigation"

import { setPassword } from "@/lib/monitoring/users"
import { appContext } from "@/lib/server/context"

export type SetPasswordState = { error?: string }

export async function setPasswordAction(
  _previous: SetPasswordState,
  form: FormData,
): Promise<SetPasswordState> {
  const token = String(form.get("token") ?? "")
  const password = String(form.get("password") ?? "")
  const confirmation = String(form.get("confirmation") ?? "")
  if (password !== confirmation) return { error: "Kedua kata sandi tidak sama." }

  const result = await setPassword(appContext(), { token, newPassword: password })
  if (!result.ok) {
    return {
      error:
        result.reason === "too-short"
          ? "Kata sandi minimal 8 karakter."
          : "Tautan ini tidak berlaku lagi. Minta Admin mengirim ulang email atur kata sandi.",
    }
  }
  redirect("/login?sandi=tersimpan")
}
