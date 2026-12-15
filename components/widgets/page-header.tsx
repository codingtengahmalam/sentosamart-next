import Link from "next/link"
import { ChevronLeftIcon } from "lucide-react"
import type { ReactNode } from "react"

/** Page title with an optional back link, a caption line and actions on the right. */
export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  back?: { label: string; href: string }
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        {back && (
          <Link
            href={back.href}
            className="flex items-center gap-0.5 text-sm font-semibold text-brand hover:text-brand-hover"
          >
            <ChevronLeftIcon aria-hidden className="size-3.5" />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl leading-8 font-bold tracking-[-0.01em]">{title}</h1>
        {description && (
          <p className="text-xs leading-4 text-content-tertiary">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
