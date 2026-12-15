// Sample figures copied from the design boards. Display only; nothing here is real data.

import type { HourlyPoint } from "@/components/widgets/hourly-bar-chart"

/** Saturday 12 December 2026, 23.45 WIB. */
export const SAMPLE_NOW = new Date("2026-12-12T16:45:00Z")

export const hourly: HourlyPoint[] = [
  [6, 60, 64], [7, 141, 137], [8, 191, 184], [9, 226, 219], [10, 256, 251],
  [11, 292, 284], [12, 332, 321], [13, 302, 294], [14, 263, 258], [15, 272, 266],
  [16, 320, 309], [17, 374, 361], [18, 412, 398], [19, 431, 416], [20, 376, 365],
  [21, 296, 290], [22, 214, 205], [23, 52, 206],
].map(([hour, value, average]) => ({
  hour,
  value: value * 1e6,
  average: average * 1e6,
}))

export const sparkDays = ["Min 6", "Sen 7", "Sel 8", "Rab 9", "Kam 10", "Jum 11", "Sab 12"]

export const sparkSales = [4.61, 3.98, 3.92, 4.05, 4.11, 4.46, 4.82].map((v, i) => ({
  label: sparkDays[i],
  value: v * 1e9,
}))

export const sparkTransactions = [59100, 51800, 51200, 52600, 53400, 57900, 61204].map(
  (value, i) => ({ label: sparkDays[i], value }),
)

export const categories = [
  ["Sembako", 0.314], ["Minuman", 0.172], ["Makanan ringan", 0.148],
  ["Susu dan olahan", 0.116], ["Kebutuhan rumah", 0.109],
  ["Perawatan diri", 0.087], ["Lainnya", 0.054],
] as const

export type RegionSample = {
  name: string
  stores: number
  sales: number
  average: number
  change: number
  memberShare: number
}

export const regions: RegionSample[] = [
  { name: "Jabodetabek", stores: 48, sales: 1.94e9, average: 1.851e9, change: 0.048, memberShare: 0.443 },
  { name: "Jawa Barat", stores: 31, sales: 0.98e9, average: 0.959e9, change: 0.022, memberShare: 0.398 },
  { name: "Jawa Timur", stores: 25, sales: 0.79e9, average: 0.779e9, change: 0.014, memberShare: 0.405 },
  { name: "Jawa Tengah dan DIY", stores: 24, sales: 0.71e9, average: 0.758e9, change: -0.063, memberShare: 0.371 },
  { name: "Bali dan Nusa Tenggara", stores: 14, sales: 0.4e9, average: 0.378e9, change: 0.059, memberShare: 0.429 },
]

export type StoreSample = {
  code: string
  name: string
  region: string
  sales: number
  change: number | null
  stockouts: number
  late: string | null
}

export const attentionStores: StoreSample[] = [
  { code: "SB01", name: "SM Solo Baru", region: "Jawa Tengah dan DIY", sales: 21_400_000, change: -0.24, stockouts: 2, late: null },
  { code: "BT01", name: "SM Bekasi Timur", region: "Jabodetabek", sales: 38_900_000, change: -0.117, stockouts: 4, late: null },
  { code: "GN01", name: "SM Gianyar", region: "Bali dan Nusa Tenggara", sales: 17_200_000, change: null, stockouts: 1, late: "21.04" },
  { code: "DR01", name: "SM Darmo", region: "Jawa Timur", sales: 33_100_000, change: 0.008, stockouts: 3, late: null },
  { code: "CU01", name: "SM Cimahi Utara", region: "Jawa Barat", sales: 12_600_000, change: null, stockouts: 0, late: "20.52" },
]

export const topProducts = [
  ["Beras premium 5 kg", 212.4e6], ["Minyak goreng 2 L", 171.9e6],
  ["Air mineral 600 ml (dus)", 133.0e6], ["Susu UHT 1 L", 118.6e6],
  ["Gula pasir 1 kg", 96.2e6],
] as const

export const expiring = [
  { product: "Yoghurt plain 250 ml", batch: "YP-1201", qty: 16, expiry: new Date("2026-12-14T05:00:00Z"), days: 2 },
  { product: "Roti sobek cokelat", batch: "RS-1209", qty: 22, expiry: new Date("2026-12-15T05:00:00Z"), days: 3 },
  { product: "Susu UHT 1 L", batch: "SU-1102", qty: 40, expiry: new Date("2026-12-17T05:00:00Z"), days: 5 },
  { product: "Keju slice 10 lembar", batch: "KS-1110", qty: 10, expiry: new Date("2026-12-19T05:00:00Z"), days: 7 },
]
