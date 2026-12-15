import type { Role } from "@/lib/roles"

export type MenuIcon = "home" | "chart" | "store" | "tag" | "user" | "control"

export type BadgeKey = "stok" | "alert" | "statusData"

export type MenuItem = {
  kind: "item"
  id: string
  label: string
  href: string
  icon?: MenuIcon
  badge?: number
}

export type MenuGroup = {
  kind: "group"
  id: string
  label: string
  icon: MenuIcon
  items: MenuItem[]
}

export type MenuEntry = MenuItem | MenuGroup

type ItemDef = Omit<MenuItem, "kind" | "badge"> & {
  roles: readonly Role[]
  badgeKey?: BadgeKey
}

const VIEWERS = ["bi_lead", "bi_analyst", "regional_manager", "store_manager"] as const
const ALL_STORES_VIEWERS = ["bi_lead", "bi_analyst"] as const

const MONITORING: ItemDef[] = [
  { id: "ringkasan", label: "Ringkasan", href: "/ringkasan", roles: VIEWERS },
  { id: "penjualan", label: "Penjualan", href: "/penjualan", roles: VIEWERS },
  { id: "stok", label: "Stok", href: "/stok", roles: VIEWERS, badgeKey: "stok" },
  { id: "member", label: "Member card", href: "/member", roles: VIEWERS },
  { id: "laporan", label: "Laporan", href: "/laporan", roles: VIEWERS },
  { id: "alert", label: "Alert", href: "/alert", roles: VIEWERS, badgeKey: "alert" },
  {
    id: "status-data",
    label: "Status data toko",
    href: "/status-data",
    roles: ALL_STORES_VIEWERS,
    badgeKey: "statusData",
  },
]

const BEFORE: ItemDef[] = [
  { id: "beranda", label: "Beranda", href: "/beranda", icon: "home", roles: ["admin"] },
]

const AFTER: ItemDef[] = [
  { id: "toko", label: "Toko dan wilayah", href: "/toko", icon: "store", roles: ["admin"] },
  {
    id: "katalog",
    label: "Katalog produk",
    href: "/katalog",
    icon: "tag",
    roles: ["admin", ...VIEWERS],
  },
  { id: "pengguna", label: "Pengguna", href: "/pengguna", icon: "user", roles: ["admin"] },
]

const CONTROL: ItemDef = {
  id: "kontrol",
  label: "Kontrol demo",
  href: "/kontrol",
  icon: "control",
  roles: ["admin"],
}

export type MenuOptions = {
  /** Counts shown next to Stok, Alert and Status data toko. Zero or missing hides the badge. */
  badges?: Partial<Record<BadgeKey, number>>
  /** The control page exists only while the simulated Store System is on. */
  simulatorEnabled?: boolean
}

/** The sidebar menu for a role, in display order. */
export function menuForRole(role: Role, options: MenuOptions = {}): MenuEntry[] {
  const toItem = ({ id, label, href, icon, badgeKey }: ItemDef): MenuItem => {
    const count = badgeKey ? options.badges?.[badgeKey] : undefined
    return { kind: "item", id, label, href, icon, ...(count ? { badge: count } : {}) }
  }
  const allowed = (defs: ItemDef[]) =>
    defs.filter((def) => def.roles.includes(role)).map(toItem)

  const monitoring = allowed(MONITORING)
  return [
    ...allowed(BEFORE),
    ...(monitoring.length
      ? [
          {
            kind: "group" as const,
            id: "monitoring",
            label: "Monitoring",
            icon: "chart" as const,
            items: monitoring,
          },
        ]
      : []),
    ...allowed(options.simulatorEnabled ? [...AFTER, CONTROL] : AFTER),
  ]
}
