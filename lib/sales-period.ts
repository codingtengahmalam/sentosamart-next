import type { SalesPeriod } from "@/lib/monitoring/sales"

const DAY = /^\d{4}-\d{2}-\d{2}$/

export const PERIOD_LABELS = {
  "hari-ini": "Hari ini",
  "7-hari": "7 hari",
  "30-hari": "30 hari",
  "bulan-ini": "Bulan ini",
  pilih: "Pilih tanggal",
} as const

type Params = Record<string, string | string[] | undefined>

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined)

/** `?periode=7-hari` or `?periode=pilih&dari=2026-12-01&sampai=2026-12-07`; anything else is today. */
export function parseSalesPeriod(params: Params, allowed: readonly SalesPeriod["choice"][]): SalesPeriod {
  const choice = one(params.periode) as SalesPeriod["choice"] | undefined
  if (!choice || !allowed.includes(choice)) return { choice: "hari-ini" }
  if (choice === "pilih") {
    const from = one(params.dari)
    const to = one(params.sampai)
    if (!from || !to || !DAY.test(from) || !DAY.test(to)) return { choice: "hari-ini" }
    return { choice, from, to }
  }
  return { choice }
}

/** The query string of a period, for links that keep it. */
export function periodQuery(period: SalesPeriod): Record<string, string> {
  if (period.choice === "hari-ini") return {}
  if (period.choice === "pilih") return { periode: "pilih", dari: period.from, sampai: period.to }
  return { periode: period.choice }
}

/** `/penjualan?periode=7-hari&wilayah=2`. */
export function hrefWith(path: string, period: SalesPeriod, extra: Record<string, string | number> = {}): string {
  const query = new URLSearchParams({
    ...periodQuery(period),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])),
  })
  const text = query.toString()
  return text ? `${path}?${text}` : path
}
