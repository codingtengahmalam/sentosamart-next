"use client"

import { SidebarNav } from "@/components/shell/sidebar-nav"
import { Sidebar } from "@/components/ui/sidebar"
import { menuForRole, type MenuOptions } from "@/lib/navigation"
import type { Role } from "@/lib/roles"

export type AppSidebarProps = MenuOptions & {
  role: Role
  /** Overrides the active item; by default it follows the URL. */
  activeId?: string
}

/** The app's left sidebar: fixed on desktop, a sheet on mobile. */
export function AppSidebar({ role, activeId, ...options }: AppSidebarProps) {
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarNav menu={menuForRole(role, options)} activeId={activeId} />
    </Sidebar>
  )
}
