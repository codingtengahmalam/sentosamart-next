import { redirect } from "next/navigation"
import { Suspense } from "react"

import { homePathFor, requireUser } from "@/lib/server/session"

async function HomeRedirect(): Promise<null> {
  const user = await requireUser()
  redirect(homePathFor(user.role))
}

/** "/" sends each role to its home page, and visitors to the login page. */
export default function Home() {
  return (
    <Suspense>
      <HomeRedirect />
    </Suspense>
  )
}
