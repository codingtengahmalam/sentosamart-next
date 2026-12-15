import { LogOutIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Suspense } from "react"

import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { LoadingState } from "@/components/widgets/states"
import { readConfig } from "@/lib/config"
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

/** Sidebar and topbar for the signed-in user; the session is read behind Suspense. */
async function SignedInShell({ children }: { children: ReactNode }) {
  const user = await requireUser()
  const config = readConfig()
  return (
    <AppShell
      role={user.role}
      userName={user.name}
      simulatorEnabled={config.simulatorEnabled}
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
