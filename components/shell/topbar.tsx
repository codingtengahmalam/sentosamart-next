import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { SidebarTrigger } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

export type Crumb = { label: string; href?: string }

export type TopbarUser = { name: string; roleLabel: string }

export type Freshness = {
  label: string
  /** Green when every Store is fresh; amber when some are Late. */
  tone?: "positive" | "warning"
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1 ? [words[0][0], words[words.length - 1][0]] : [...(words[0] ?? "").slice(0, 2)]
  return letters.join("").toUpperCase()
}

/** Breadcrumb: the first crumb is the section, the rest are the current page. */
export function TopbarBreadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  const [section, ...rest] = crumbs
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 text-sm leading-5 text-content-secondary">
      {section &&
        (section.href ? (
          <Link href={section.href} className="hover:text-content">
            {section.label}
          </Link>
        ) : (
          <span>{section.label}</span>
        ))}
      {rest.map((crumb, i) => (
        <Fragment key={`${crumb.label}-${i}`}>
          <span aria-hidden> / </span>
          {crumb.href && i < rest.length - 1 ? (
            <Link href={crumb.href} className="font-semibold text-content hover:underline">
              {crumb.label}
            </Link>
          ) : (
            <span
              className="font-semibold text-content"
              aria-current={i === rest.length - 1 ? "page" : undefined}
            >
              {crumb.label}
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  )
}

export function FreshnessPill({ label, tone = "positive" }: Freshness) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs leading-4 font-medium",
        tone === "positive" ? "bg-positive-bg text-positive" : "bg-warning-bg text-warning",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          tone === "positive" ? "bg-positive-solid" : "bg-warning-solid",
        )}
      />
      {label}
    </span>
  )
}

export function UserIdentity({ name, roleLabel }: TopbarUser) {
  return (
    <div className="flex items-center gap-2.5 pl-2">
      <div
        aria-hidden
        className="flex size-8 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-content"
      >
        {initials(name)}
      </div>
      <div className="flex flex-col">
        <span className="text-sm leading-5 font-medium text-content">{name}</span>
        <span className="text-xs leading-4 text-content-tertiary">{roleLabel}</span>
      </div>
    </div>
  )
}

/** Top bar: breadcrumb, freshness pill and the signed-in user. */
export function Topbar({
  crumbs,
  breadcrumb,
  freshness,
  user,
  userAction,
  showSidebarTrigger = true,
}: {
  crumbs?: Crumb[]
  /** Rendered instead of `crumbs`, e.g. a breadcrumb that follows the URL. */
  breadcrumb?: ReactNode
  freshness?: Freshness
  user: TopbarUser
  /** After the user, e.g. the log-out button. */
  userAction?: ReactNode
  /** The mobile menu button; needs a SidebarProvider above it. */
  showSidebarTrigger?: boolean
}) {
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-stroke bg-surface px-6 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {showSidebarTrigger && <SidebarTrigger className="-ml-2 md:hidden" />}
        {breadcrumb ?? <TopbarBreadcrumb crumbs={crumbs ?? []} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {freshness && <FreshnessPill {...freshness} />}
        <UserIdentity {...user} />
        {userAction}
      </div>
    </header>
  )
}
