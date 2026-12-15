import { LogOutIcon } from "lucide-react"
import { connection } from "next/server"
import type { ReactNode } from "react"
import { Suspense } from "react"

import { AppShell } from "@/components/shell/app-shell"
import type { Freshness } from "@/components/shell/topbar"
import { Button } from "@/components/ui/button"
import { LoadingState } from "@/components/widgets/states"
import { businessDayOf } from "@/lib/business-day"
import { readConfig } from "@/lib/config"
import { formatDateShort, formatTimeWib } from "@/lib/format"
import { countAlertsNeedingAttention } from "@/lib/monitoring/alert-history"
import { countLateStores } from "@/lib/monitoring/late"
import type { ActingUser } from "@/lib/monitoring/context"
import { lastSalesPullAt } from "@/lib/monitoring/pulls"
import { countOutOfStock } from "@/lib/monitoring/stock"
import { appContext } from "@/lib/server/context"
import { requireUser } from "@/lib/server/session"

import { logoutAction } from "./actions"

function LogoutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" size="icon-sm" aria-label="Keluar" title="Keluar">
        <LogOutIcon aria-hidden />
      </Button>
    </form>
  )
}

/** "Penjualan per 10.00 WIB": the last successful sales Pull of the Stores the user sees. */
async function salesFreshness(user: ActingUser): Promise<Freshness> {
  const at = await lastSalesPullAt(appContext(), user)
  if (!at) return { label: "Belum ada data penjualan", tone: "warning" }
  await connection()
  const sameDay = businessDayOf(at) === businessDayOf(new Date())
  return { label: `Penjualan per ${sameDay ? "" : `${formatDateShort(at)}, `}${formatTimeWib(at)}` }
}

/** Sidebar and topbar for the signed-in user; the session is read behind Suspense. */
async function SignedInShell({ children }: { children: ReactNode }) {
  const user = await requireUser()
  const config = readConfig()
  const viewer = user.role !== "admin"
  await connection()
  const now = new Date()
  const [freshness, outOfStock, late, alerts] = await Promise.all([
    salesFreshness(user),
    viewer ? countOutOfStock(appContext(), user) : Promise.resolve(0),
    user.scope.kind === "all" && viewer ? countLateStores(appContext(), user) : Promise.resolve(0),
    viewer ? countAlertsNeedingAttention(appContext(), user, { now }) : Promise.resolve(0),
  ])
  return (
    <AppShell
      role={user.role}
      userName={user.name}
      simulatorEnabled={config.simulatorEnabled}
      freshness={freshness}
      badges={{ stok: outOfStock, alert: alerts, statusData: late }}
      userAction={<LogoutButton />}
    >
      {children}
    </AppShell>
  )
}

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 flex-col bg-page p-6">
          <LoadingState />
        </div>
      }
    >
      <SignedInShell>{children}</SignedInShell>
    </Suspense>
  )
}
