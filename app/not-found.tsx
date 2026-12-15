import type { Metadata } from "next"

import { NotFoundCard } from "@/components/widgets/not-found-card"

export const metadata: Metadata = { title: "Halaman tidak ditemukan · Sentosa Mart" }

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col bg-page p-6">
      <NotFoundCard />
    </main>
  )
}
