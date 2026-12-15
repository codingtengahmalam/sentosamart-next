"use server"

import { refresh } from "next/cache"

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
