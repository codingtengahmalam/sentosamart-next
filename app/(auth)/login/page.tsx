import type { Metadata } from "next"
import { Suspense } from "react"

import { LoginForm } from "./login-form"

export const metadata: Metadata = { title: "Masuk · Sentosa Mart" }

export default function LoginPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl leading-7 font-bold">Masuk ke Back office</h1>
        <p className="text-sm text-content-secondary">Monitoring penjualan, stok dan member.</p>
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  )
}
