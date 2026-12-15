import Link from "next/link"
import { SearchXIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"

/**
 * Not-found card, in the layout of board 15. Out-of-scope requests use it too,
 * so the copy never names the record or mentions access (docs/design/README.md).
 */
export function NotFoundCard({
  homeHref = "/",
  homeLabel = "Kembali ke beranda",
}: {
  homeHref?: string
  homeLabel?: string
}) {
  return (
    <div className="mx-auto mt-16 flex w-full max-w-[480px] flex-col items-start gap-3 rounded-lg border border-stroke bg-surface p-8">
      <div className="flex size-11 items-center justify-center rounded-full bg-surface-muted">
        <SearchXIcon aria-hidden className="size-[18px] text-content-secondary" />
      </div>
      <h1 className="mt-2 text-xl leading-7 font-bold">Halaman tidak ditemukan</h1>
      <p className="text-content-secondary">
        Halaman yang Anda buka tidak ada atau tidak tersedia. Periksa alamatnya, atau
        kembali ke halaman awal.
      </p>
      <Link href={homeHref} className={buttonVariants({ className: "mt-2" })}>
        {homeLabel}
      </Link>
    </div>
  )
}
