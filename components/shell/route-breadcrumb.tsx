"use client"

import { usePathname } from "next/navigation"

import { TopbarBreadcrumb, type Crumb } from "@/components/shell/topbar"
import { menuForRole, type MenuEntry } from "@/lib/navigation"
import type { Role } from "@/lib/roles"

/** "Back office / Pengguna" or "Monitoring / Penjualan", from the URL and the role's menu. */
export function crumbsForPath(menu: MenuEntry[], pathname: string): Crumb[] {
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  for (const entry of menu) {
    if (entry.kind === "group") {
      const item = entry.items.find((i) => matches(i.href))
      if (item) return [{ label: entry.label }, { label: item.label, href: item.href }]
    } else if (matches(entry.href)) {
      return [{ label: "Back office" }, { label: entry.label, href: entry.href }]
    }
  }
  return [{ label: "Back office" }]
}

export function RouteBreadcrumb({ role }: { role: Role }) {
  const pathname = usePathname()
  return (
    <TopbarBreadcrumb crumbs={crumbsForPath(menuForRole(role, { simulatorEnabled: true }), pathname)} />
  )
}
