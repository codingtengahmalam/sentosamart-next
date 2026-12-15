import { describe, expect, it } from "vitest"

import { menuForRole, type MenuEntry } from "@/lib/navigation"

/** Flattens the menu to item ids in display order, groups included. */
function ids(menu: MenuEntry[]): string[] {
  return menu.flatMap((entry) =>
    entry.kind === "group" ? entry.items.map((item) => item.id) : [entry.id],
  )
}

describe("menuForRole", () => {
  it("gives the BI Lead every monitoring page and the catalog", () => {
    expect(ids(menuForRole("bi_lead"))).toEqual([
      "ringkasan",
      "penjualan",
      "stok",
      "member",
      "laporan",
      "alert",
      "status-data",
      "katalog",
    ])
  })

  it("gives the BI Analyst the same pages as the BI Lead", () => {
    expect(ids(menuForRole("bi_analyst"))).toEqual(ids(menuForRole("bi_lead")))
  })

  it("hides Status data toko from the Regional Manager", () => {
    expect(ids(menuForRole("regional_manager"))).toEqual([
      "ringkasan",
      "penjualan",
      "stok",
      "member",
      "laporan",
      "alert",
      "katalog",
    ])
  })

  it("gives the Store Manager the same pages as the Regional Manager", () => {
    expect(ids(menuForRole("store_manager"))).toEqual(
      ids(menuForRole("regional_manager")),
    )
  })

  it("gives the Admin the back office and no monitoring pages", () => {
    expect(ids(menuForRole("admin"))).toEqual([
      "beranda",
      "toko",
      "katalog",
      "pengguna",
    ])
  })

  it("adds the control page for the Admin when the simulator is on", () => {
    expect(ids(menuForRole("admin", { simulatorEnabled: true }))).toEqual([
      "beranda",
      "toko",
      "katalog",
      "pengguna",
      "kontrol",
    ])
  })

  it("never shows the control page to other roles", () => {
    expect(ids(menuForRole("bi_lead", { simulatorEnabled: true }))).not.toContain(
      "kontrol",
    )
  })

  it("groups the monitoring pages under Monitoring", () => {
    const [group] = menuForRole("store_manager")
    expect(group).toMatchObject({ kind: "group", label: "Monitoring" })
  })

  it("puts the badge counts it is given on Stok, Alert and Status data toko", () => {
    const menu = menuForRole("bi_lead", {
      badges: { stok: 27, alert: 7, statusData: 3 },
    })
    const items = menu.flatMap((e) => (e.kind === "group" ? e.items : [e]))
    const badges = Object.fromEntries(items.map((i) => [i.id, i.badge]))
    expect(badges).toMatchObject({
      stok: 27,
      alert: 7,
      "status-data": 3,
      ringkasan: undefined,
    })
  })

  it("hides a badge whose count is zero", () => {
    const menu = menuForRole("store_manager", { badges: { stok: 0, alert: 2 } })
    const items = menu.flatMap((e) => (e.kind === "group" ? e.items : [e]))
    expect(items.find((i) => i.id === "stok")?.badge).toBeUndefined()
    expect(items.find((i) => i.id === "alert")?.badge).toBe(2)
  })
})
