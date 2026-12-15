"use client"

import { useActionState } from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { InlineBanner } from "@/components/widgets/inline-banner"

import { loginAction, type LoginState } from "./actions"

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {})
  const passwordSet = useSearchParams().get("sandi") === "tersimpan"
  return (
    <form action={action} className="flex flex-col gap-4">
      {passwordSet && !state.error && (
        <InlineBanner tone="positive" title="Kata sandi tersimpan">
          Masuk dengan email dan kata sandi barumu.
        </InlineBanner>
      )}
      {state.error && <InlineBanner tone="negative" icon={null} title={state.error} />}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.email}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Kata sandi</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Button type="submit" disabled={pending} className="mt-1">
        {pending ? "Memeriksa…" : "Masuk"}
      </Button>
    </form>
  )
}
