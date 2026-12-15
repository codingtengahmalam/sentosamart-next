"use server"

import { refresh } from "next/cache"

import { parseWibDateTime } from "@/lib/business-day"
import { checkLateStores } from "@/lib/monitoring/late"
import { appContext } from "@/lib/server/context"
import { textField, type FormState } from "@/lib/server/forms"
import { requireRole } from "@/lib/server/session"
import { appSimulator } from "@/lib/server/simulator"

/** The simulator, for an Admin only; null when it is turned off. */
async function adminSimulator() {
  await requireRole("admin")
  return appSimulator()
}

/** Scenario "a product goes out of stock" (user story 35). Takes effect at the next stock Pull. */
export async function forceOutOfStockAction(_previous: FormState, form: FormData): Promise<FormState> {
  const simulator = await adminSimulator()
  if (!simulator) return { error: "Simulator tidak aktif." }
  const storeCode = textField(form, "storeCode")
  const productCode = textField(form, "productCode")
  if (!storeCode) return { error: "Pilih toko.", field: "storeCode" }
  if (!productCode) return { error: "Pilih produk.", field: "productCode" }
  simulator.scenarios.forceOutOfStock(storeCode, productCode)
  refresh()
  return { notice: "Stok produk dikosongkan. Tarik stok untuk melihat stockout dan alert-nya." }
}

/** Clears the scenario: the product is restocked at the next stock Pull. */
export async function clearOutOfStockAction(form: FormData): Promise<void> {
  const simulator = await adminSimulator()
  if (!simulator) return
  simulator.scenarios.clearOutOfStock(textField(form, "storeCode"), textField(form, "productCode"))
  refresh()
}

/** Scenario "a Store stops responding" (user story 37): every request fails until it responds again. */
export async function stopRespondingAction(_previous: FormState, form: FormData): Promise<FormState> {
  const simulator = await adminSimulator()
  if (!simulator) return { error: "Simulator tidak aktif." }
  const storeCode = textField(form, "storeCode")
  if (!storeCode) return { error: "Pilih toko.", field: "storeCode" }
  simulator.scenarios.stopResponding(storeCode)
  refresh()
  return { notice: "Sistem toko berhenti merespons. Tarikan berikutnya gagal; cek toko telat setelah lebih dari 2 jam." }
}

export async function respondAgainAction(form: FormData): Promise<void> {
  const simulator = await adminSimulator()
  if (!simulator) return
  simulator.scenarios.respondAgain(textField(form, "storeCode"))
  refresh()
}

export type LateCheckState = {
  error?: string
  results?: { storeName: string; storeCode: string; late: boolean; opened: boolean }[]
}

/** Runs the Late Store check at the Reference Time from the form (spec #1, module 4). */
export async function checkLateStoresAction(_previous: LateCheckState, form: FormData): Promise<LateCheckState> {
  const simulator = await adminSimulator()
  if (!simulator) return { error: "Simulator tidak aktif." }
  const referenceTime = parseWibDateTime(textField(form, "referenceTime"))
  if (!referenceTime) return { error: "Isi waktu acuan yang valid." }
  const results = await checkLateStores(appContext(), referenceTime)
  refresh()
  return {
    results: results.map((r) => ({ storeName: r.storeName, storeCode: r.storeCode, late: r.late, opened: r.opened })),
  }
}
