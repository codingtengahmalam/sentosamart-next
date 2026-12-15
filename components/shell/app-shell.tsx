import type { CSSProperties, ReactNode } from "react"

import { AppSidebar, type AppSidebarProps } from "@/components/shell/app-sidebar"
import { RouteBreadcrumb } from "@/components/shell/route-breadcrumb"
import { Topbar, type Crumb, type Freshness } from "@/components/shell/topbar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ROLE_LABELS } from "@/lib/roles"

export type AppShellProps = AppSidebarProps & {
  userName: string
  /** Without crumbs, the breadcrumb follows the URL and the role's menu. */
  crumbs?: Crumb[]
  freshness?: Freshness
  /** After the user in the topbar, e.g. the log-out button. */
  userAction?: ReactNode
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
  userAction,
  children,
  ...sidebar
}: AppShellProps) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "232px" } as CSSProperties}>
      <AppSidebar {...sidebar} />
      <SidebarInset className="min-w-0 bg-page">
        <Topbar
          crumbs={crumbs}
          breadcrumb={crumbs ? undefined : <RouteBreadcrumb role={sidebar.role} />}
          freshness={freshness}
          userAction={userAction}
          user={{ name: userName, roleLabel: ROLE_LABELS[sidebar.role] }}
        />
        <div className="flex w-full max-w-[1240px] flex-col gap-4 p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
