"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { logOut } from "@/lib/monitoring/users"
import { appContext } from "@/lib/server/context"

export async function logoutAction() {
  await logOut(appContext(), await headers())
  redirect("/login")
}
