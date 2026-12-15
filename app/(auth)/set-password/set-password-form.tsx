"use client"

import { useActionState } from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { InlineBanner } from "@/components/widgets/inline-banner"

import { setPasswordAction, type SetPasswordState } from "./actions"

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(setPasswordAction, {})
  const token = useSearchParams().get("token") ?? ""
  if (!token) {
    return (
      <InlineBanner tone="negative" icon={null} title="Tautan tidak lengkap">
        Buka tautan dari email atur kata sandi, atau minta Admin mengirim ulang.
      </InlineBanner>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <InlineBanner tone="negative" icon={null} title={state.error} />}
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Kata sandi baru</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <p className="text-xs leading-4 text-content-tertiary">Minimal 8 karakter.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmation">Ulangi kata sandi</Label>
        <Input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <Button type="submit" disabled={pending} className="mt-1">
        {pending ? "Menyimpan…" : "Simpan kata sandi"}
      </Button>
    </form>
  )
}
