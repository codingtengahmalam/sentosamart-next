import { describe, expect, it } from "vitest"

import {
  formatDateLong,
  formatDateShort,
  formatDayRange,
  formatDelta,
  formatDuration,
  formatNumber,
  formatPercent,
  formatPointsDelta,
  formatRupiah,
  formatRupiahShort,
  formatTime,
  formatTimeWib,
} from "@/lib/format"

describe("formatRupiahShort", () => {
  it("shows miliar as M with two decimals", () => {
    expect(formatRupiahShort(4_820_000_000)).toBe("Rp4,82 M")
  })

  it("shows juta as jt with one decimal", () => {
    expect(formatRupiahShort(33_100_000)).toBe("Rp33,1 jt")
  })

  it("shows ribu as rb with one decimal", () => {
    expect(formatRupiahShort(78_000)).toBe("Rp78,0 rb")
  })

  it("can force miliar for side-by-side comparisons", () => {
    expect(formatRupiahShort(980_000_000, { unit: "M" })).toBe("Rp0,98 M")
  })

  it("keeps the sign of negative amounts", () => {
    expect(formatRupiahShort(-33_100_000)).toBe("-Rp33,1 jt")
  })
})

describe("formatRupiah", () => {
  it("shows the full amount with dot thousands separators", () => {
    expect(formatRupiah(21_400_000)).toBe("Rp21.400.000")
  })

  it("rounds to whole Rupiah", () => {
    expect(formatRupiah(78_749.6)).toBe("Rp78.750")
  })
})

describe("formatNumber", () => {
  it("uses dot thousands separators", () => {
    expect(formatNumber(61_204)).toBe("61.204")
  })

  it("uses a comma for decimals when asked", () => {
    expect(formatNumber(1.5, 1)).toBe("1,5")
  })
})

describe("formatPercent", () => {
  it("shows a ratio as a percentage with one decimal", () => {
    expect(formatPercent(0.416)).toBe("41,6%")
  })
})

describe("formatDelta", () => {
  it("shows a rise with an up triangle", () => {
    expect(formatDelta(0.031)).toBe("▲ 3,1%")
  })

  it("shows a fall with a down triangle", () => {
    expect(formatDelta(-0.24)).toBe("▼ 24,0%")
  })

  it("shows no triangle when nothing changed", () => {
    expect(formatDelta(0)).toBe("0,0%")
  })
})

describe("formatPointsDelta", () => {
  it("shows a share change in percentage points", () => {
    expect(formatPointsDelta(0.009)).toBe("▲ 0,9 poin")
  })

  it("shows a fall in points with a down triangle", () => {
    expect(formatPointsDelta(-0.012)).toBe("▼ 1,2 poin")
  })
})

// 2026-12-12 23:45 WIB is 16:45 UTC.
const saturdayNight = new Date("2026-12-12T16:45:00Z")

describe("formatTimeWib", () => {
  it("shows the WIB clock time with a dot and the zone", () => {
    expect(formatTimeWib(saturdayNight)).toBe("23.45 WIB")
  })

  it("converts from UTC to WIB across midnight", () => {
    expect(formatTimeWib(new Date("2026-12-12T17:05:00Z"))).toBe("00.05 WIB")
  })
})

describe("formatTime", () => {
  it("shows the WIB clock time without the zone for table cells", () => {
    expect(formatTime(new Date("2026-12-12T02:04:00Z"))).toBe("09.04")
  })
})

describe("formatDateLong", () => {
  it("shows weekday, day, month and year in Indonesian", () => {
    expect(formatDateLong(saturdayNight)).toBe("Sabtu, 12 Desember 2026")
  })

  it("uses the WIB Business Day, not the UTC date", () => {
    expect(formatDateLong(new Date("2026-12-12T17:30:00Z"))).toBe(
      "Minggu, 13 Desember 2026",
    )
  })
})

describe("formatDateShort", () => {
  it("abbreviates the month", () => {
    expect(formatDateShort(saturdayNight)).toBe("12 Des 2026")
  })

  it("uses Indonesian month abbreviations", () => {
    expect(formatDateShort(new Date("2026-08-28T05:00:00Z"))).toBe("28 Agu 2026")
  })
})

describe("formatDuration", () => {
  it("shows hours and minutes", () => {
    expect(formatDuration((2 * 60 + 53) * 60_000)).toBe("2 jam 53 menit")
  })

  it("drops the hours below one hour", () => {
    expect(formatDuration(45 * 60_000)).toBe("45 menit")
  })

  it("drops the minutes on a whole hour", () => {
    expect(formatDuration(3 * 3_600_000)).toBe("3 jam")
  })

  it("shows days for long periods", () => {
    expect(formatDuration((26 * 60 + 5) * 60_000)).toBe("1 hari 2 jam 5 menit")
  })
})

describe("formatDayRange", () => {
  it("names the month once inside a month, and the year once inside a year", () => {
    expect(formatDayRange("2026-12-01", "2026-12-12")).toBe("1 sampai 12 Desember 2026")
    expect(formatDayRange("2026-11-15", "2026-12-12")).toBe("15 November sampai 12 Desember 2026")
    expect(formatDayRange("2025-12-15", "2026-01-12")).toBe("15 Desember 2025 sampai 12 Januari 2026")
    expect(formatDayRange("2026-11-19", "2026-11-30", { short: true })).toBe("19 sampai 30 Nov")
    expect(formatDayRange("2026-12-12", "2026-12-12")).toBe("12 Desember 2026")
  })
})
