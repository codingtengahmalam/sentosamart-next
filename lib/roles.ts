/** The five roles of the spec. Each user has exactly one. */
export const ROLES = [
  "admin",
  "bi_lead",
  "bi_analyst",
  "regional_manager",
  "store_manager",
] as const

export type Role = (typeof ROLES)[number]

/** How the design names each role in the UI (topbar, users table). */
export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  bi_lead: "BI lead",
  bi_analyst: "BI analyst",
  regional_manager: "Regional manager",
  store_manager: "Store manager",
}
