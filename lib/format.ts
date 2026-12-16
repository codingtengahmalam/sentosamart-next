function decimal(value: number, digits: number): string {
  return value.toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

type RupiahUnit = "M" | "jt" | "rb"

const UNITS: Record<RupiahUnit, { size: number; digits: number }> = {
  M: { size: 1e9, digits: 2 },
  jt: { size: 1e6, digits: 1 },
  rb: { size: 1e3, digits: 1 },
}

/** `Rp4,82 M`, `Rp33,1 jt`, `Rp78,0 rb`. Pass `unit` to keep one unit across a comparison. */
export function formatRupiahShort(
  amount: number,
  options: { unit?: RupiahUnit } = {},
): string {
  const sign = amount < 0 ? "-" : ""
  const abs = Math.abs(amount)
  const unit =
    options.unit ??
    (abs >= 1e9 ? "M" : abs >= 1e6 ? "jt" : abs >= 1e3 ? "rb" : undefined)
  if (!unit) return `${sign}Rp${decimal(abs, 0)}`
  const { size, digits } = UNITS[unit]
  return `${sign}Rp${decimal(abs / size, digits)} ${unit}`
}

/** `Rp21.400.000`. */
export function formatRupiah(amount: number): string {
  const sign = amount < 0 ? "-" : ""
  return `${sign}Rp${decimal(Math.abs(amount), 0)}`
}

/** `61.204`, or `1,5` with `digits` = 1. */
export function formatNumber(value: number, digits = 0): string {
  return decimal(value, digits)
}

/** `41,6%` from the ratio 0.416. */
export function formatPercent(ratio: number, digits = 1): string {
  return `${decimal(ratio * 100, digits)}%`
}

export type DeltaDirection = "up" | "down" | "flat"

/** Direction of a change after rounding to what is displayed (one decimal). */
export function deltaDirection(change: number): DeltaDirection {
  const shown = Math.round(Math.abs(change) * 1000)
  if (shown === 0) return "flat"
  return change > 0 ? "up" : "down"
}

function withTriangle(change: number, text: string): string {
  const direction = deltaDirection(change)
  if (direction === "flat") return text
  return `${direction === "up" ? "▲" : "▼"} ${text}`
}

/** `▲ 3,1%` / `▼ 24,0%` from the relative change 0.031 / -0.24. */
export function formatDelta(change: number): string {
  return withTriangle(change, formatPercent(Math.abs(change)))
}

/** `▲ 0,9 poin` from a share change of 0.009 (0,9 percentage points). */
export function formatPointsDelta(change: number): string {
  return withTriangle(change, `${decimal(Math.abs(change) * 100, 1)} poin`)
}

// WIB is UTC+7 all year (no daylight saving), so a fixed offset is exact.
const WIB_OFFSET_MS = 7 * 3_600_000

const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]
const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]
const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
]

/** The instant's wall-clock fields in WIB. */
function wib(instant: Date) {
  const shifted = new Date(instant.getTime() + WIB_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  }
}

const pad = (n: number) => String(n).padStart(2, "0")

/** `23.45` in WIB, for table cells. */
export function formatTime(instant: Date): string {
  const { hours, minutes } = wib(instant)
  return `${pad(hours)}.${pad(minutes)}`
}

/** `23.45 WIB`. */
export function formatTimeWib(instant: Date): string {
  return `${formatTime(instant)} WIB`
}

/** `Sabtu, 12 Desember 2026` (the WIB Business Day). */
export function formatDateLong(instant: Date): string {
  const { weekday, day, month, year } = wib(instant)
  return `${WEEKDAYS[weekday]}, ${day} ${MONTHS[month]} ${year}`
}

/** `12 Des 2026` (the WIB Business Day). */
export function formatDateShort(instant: Date): string {
  const { day, month, year } = wib(instant)
  return `${day} ${MONTHS_SHORT[month]} ${year}`
}

/** Indonesian weekday name of the WIB Business Day, e.g. `Sabtu`. */
export function weekdayName(instant: Date): string {
  return WEEKDAYS[wib(instant).weekday]
}

/** `2 jam 53 menit`, `45 menit`, `1 hari 2 jam 5 menit`. Rounds down to whole minutes. */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  const parts = [
    days && `${days} hari`,
    hours && `${hours} jam`,
    minutes && `${minutes} menit`,
  ].filter(Boolean)
  return parts.length ? parts.join(" ") : "0 menit"
}

/** `23.12` on the same WIB day as `now`, otherwise `12 Des 23.12`. */
export function formatMoment(instant: Date, now: Date): string {
  const a = wib(instant)
  const b = wib(now)
  const sameDay = a.year === b.year && a.month === b.month && a.day === b.day
  return sameDay ? formatTime(instant) : `${a.day} ${MONTHS_SHORT[a.month]} ${formatTime(instant)}`
}

/** `November 2026` from `2026-11`. */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-").map(Number)
  return `${MONTHS[m - 1]} ${year}`
}

/** `Nov` from `2026-11`. */
export function formatMonthShort(month: string): string {
  return MONTHS_SHORT[Number(month.split("-")[1]) - 1]
}

/** `14 Des 2026` from a Business Day `2026-12-14`. */
export function formatBusinessDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  return `${date} ${MONTHS_SHORT[month - 1]} ${year}`
}

/** `0812 4471 2093`: a phone number's digits in groups of four. */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  if (digits.length < 8) return phone
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ")
}

/**
 * A range of Business Days: `1 sampai 12 Desember 2026`,
 * `15 November sampai 12 Desember 2026`, or with `short` months and no
 * year, `19 sampai 30 Nov`.
 */
export function formatDayRange(from: string, to: string, options: { short?: boolean } = {}): string {
  const [fy, fm, fd] = from.split("-").map(Number)
  const [ty, tm, td] = to.split("-").map(Number)
  const months = options.short ? MONTHS_SHORT : MONTHS
  const end = options.short ? `${td} ${months[tm - 1]}` : `${td} ${months[tm - 1]} ${ty}`
  if (from === to) return end
  if (fy === ty && fm === tm) return `${fd} sampai ${end}`
  if (fy === ty || options.short) return `${fd} ${months[fm - 1]} sampai ${end}`
  return `${fd} ${months[fm - 1]} ${fy} sampai ${end}`
}
