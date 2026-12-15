"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { logIn } from "@/lib/monitoring/users"
import { appContext } from "@/lib/server/context"
import { homePathFor } from "@/lib/server/session"

export type LoginState = { email?: string; error?: string }

export async function loginAction(_previous: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "")
  const password = String(form.get("password") ?? "")
  if (!email || !password) return { email, error: "Isi email dan kata sandi." }

  const result = await logIn(appContext(), { email, password }, await headers())
  if (!result.ok) {
    return {
      email,
      error:
        result.reason === "disabled"
          ? "Akses akun ini sudah dicabut. Hubungi Admin."
          : "Email atau kata sandi salah.",
    }
  }
  redirect(homePathFor(result.user.role))
}
