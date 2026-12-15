import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** A white card section with a heading row (title, legend or action) and content. */
export function Panel({
  title,
  description,
  aside,
  children,
  className,
}: {
  title?: ReactNode
  description?: ReactNode
  /** Right side of the heading row: a legend, a link or buttons. */
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-lg border border-stroke bg-surface p-5",
        className,
      )}
    >
      {(title || aside) && (
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {title && <h2 className="text-base leading-6 font-semibold">{title}</h2>}
            {description && (
              <p className="text-sm leading-5 text-content-secondary">{description}</p>
            )}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

/** The bold brand link used in panel headers and footers ("Semua alert", "Detail"). */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-sm font-semibold text-brand underline underline-offset-3 hover:text-brand-hover"
    >
      {children}
    </Link>
  )
}

/** Right-aligned footer row for a panel link. */
export function PanelFooter({ children }: { children: ReactNode }) {
  return <div className="flex justify-end">{children}</div>
}
