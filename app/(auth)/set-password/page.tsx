import type { Metadata } from "next"
import { Suspense } from "react"

import { SetPasswordForm } from "./set-password-form"

export const metadata: Metadata = { title: "Atur kata sandi · Sentosa Mart" }

export default function SetPasswordPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl leading-7 font-bold">Atur kata sandi</h1>
        <p className="text-sm text-content-secondary">Kata sandi ini hanya kamu yang tahu.</p>
      </div>
      <Suspense>
        <SetPasswordForm />
      </Suspense>
    </>
  )
}
