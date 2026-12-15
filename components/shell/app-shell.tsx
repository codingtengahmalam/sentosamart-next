import type { CSSProperties, ReactNode } from "react"

import { AppSidebar, type AppSidebarProps } from "@/components/shell/app-sidebar"
import { Topbar, type Crumb, type Freshness } from "@/components/shell/topbar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ROLE_LABELS } from "@/lib/roles"

export type AppShellProps = AppSidebarProps & {
  userName: string
  crumbs: Crumb[]
  freshness?: Freshness
  children: ReactNode
}

/**
 * Sidebar + topbar + the page column (max 1240px, 24px padding, 16px gaps).
 * Callers pass only the role, the badge counts and what the topbar shows.
 */
export function AppShell({
  userName,
  crumbs,
  freshness,
  children,
  ...sidebar
}: AppShellProps) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "232px" } as CSSProperties}>
      <AppSidebar {...sidebar} />
      <SidebarInset className="min-w-0 bg-page">
        <Topbar
          crumbs={crumbs}
          freshness={freshness}
          user={{ name: userName, roleLabel: ROLE_LABELS[sidebar.role] }}
        />
        <div className="flex w-full max-w-[1240px] flex-col gap-4 p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
