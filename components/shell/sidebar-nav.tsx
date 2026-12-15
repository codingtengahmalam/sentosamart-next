"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import {
  ChevronDownIcon,
  HouseIcon,
  type LucideIcon,
  SlidersHorizontalIcon,
  StoreIcon,
  TagIcon,
  TrendingUpIcon,
  UserIcon,
} from "lucide-react"

import { LogoLockup } from "@/components/shell/logo"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import type { MenuEntry, MenuIcon, MenuItem } from "@/lib/navigation"
import { cn } from "@/lib/utils"

const ICONS: Record<MenuIcon, LucideIcon> = {
  home: HouseIcon,
  chart: TrendingUpIcon,
  store: StoreIcon,
  tag: TagIcon,
  user: UserIcon,
  control: SlidersHorizontalIcon,
}

function isActive(item: MenuItem, activeId: string | undefined, pathname: string) {
  if (activeId) return item.id === activeId
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

function CountBadge({ count }: { count: number }) {
  return (
    <span className="ml-auto rounded-full bg-surface-muted px-2 py-0.5 text-xs leading-4 font-medium text-content tabular-nums">
      {count}
    </span>
  )
}

function NavLink({
  item,
  active,
  nested,
}: {
  item: MenuItem
  active: boolean
  nested?: boolean
}) {
  const Icon = item.icon ? ICONS[item.icon] : undefined
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm leading-5 font-medium text-content-secondary transition-colors hover:bg-page hover:text-content focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        nested ? "min-h-9 pl-[38px]" : "min-h-10",
        active && "bg-brand-subtle font-semibold text-brand hover:bg-brand-subtle hover:text-brand",
      )}
    >
      {Icon && <Icon aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />}
      <span>{item.label}</span>
      {item.badge ? <CountBadge count={item.badge} /> : null}
    </Link>
  )
}

/**
 * The sidebar's content: logo, role menu and footer note.
 * Pure presentation of a menu from `menuForRole`; `AppSidebar` places it in the page.
 */
export function SidebarNav({
  menu,
  activeId,
  className,
}: {
  menu: MenuEntry[]
  /** Overrides the active item; by default it follows the URL. */
  activeId?: string
  className?: string
}) {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Navigasi utama"
      className={cn("flex h-full flex-col gap-6 bg-surface px-3 py-5 text-content", className)}
    >
      <LogoLockup />
      <div className="flex flex-col gap-0.5">
        {menu.map((entry) =>
          entry.kind === "group" ? (
            <NavGroup
              key={entry.id}
              entry={entry}
              activeId={activeId}
              pathname={pathname}
            />
          ) : (
            <NavLink
              key={entry.id}
              item={entry}
              active={isActive(entry, activeId, pathname)}
            />
          ),
        )}
      </div>
      <p className="mt-auto border-t border-stroke px-2.5 pt-4 text-xs leading-4 text-content-tertiary">
        Semua angka dalam Rupiah. Zona waktu WIB.
      </p>
    </nav>
  )
}

function NavGroup({
  entry,
  activeId,
  pathname,
}: {
  entry: Extract<MenuEntry, { kind: "group" }>
  activeId: string | undefined
  pathname: string
}) {
  const [open, setOpen] = useState(true)
  const Icon = ICONS[entry.icon]
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm leading-5 font-semibold text-content hover:bg-page focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <Icon aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />
        <span>{entry.label}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn("ml-auto size-4 transition-transform", open && "rotate-180")}
          strokeWidth={1.8}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-0.5 pt-0.5">
        {entry.items.map((item) => (
          <NavLink
            key={item.id}
            item={item}
            nested
            active={isActive(item, activeId, pathname)}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  )
}
