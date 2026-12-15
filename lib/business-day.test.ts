import { describe, expect, it } from "vitest";

import {
  addBusinessDays,
  businessDayOf,
  businessDaysBetween,
  parseWibDateTime,
  startOfBusinessDay,
  timeOfBusinessDay,
  toWibDateTimeInput,
  weekdayOf,
} from "./business-day";

describe("Business Day (WIB)", () => {
  it("puts 17:00 UTC into the next WIB day", () => {
    expect(businessDayOf(new Date("2026-12-14T16:59:59Z"))).toBe("2026-12-14");
    expect(businessDayOf(new Date("2026-12-14T17:00:00Z"))).toBe("2026-12-15");
  });

  it("starts a Business Day at 00:00 WIB", () => {
    expect(startOfBusinessDay("2026-12-15").toISOString()).toBe("2026-12-14T17:00:00.000Z");
  });

  it("counts days across month ends", () => {
    expect(addBusinessDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addBusinessDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(businessDaysBetween("2026-12-30", "2027-01-01")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("knows the weekday and time of day in WIB", () => {
    expect(weekdayOf("2026-12-15")).toBe(2); // a Tuesday
    expect(timeOfBusinessDay(new Date("2026-12-15T03:00:00Z"))).toBe(10 * 3_600_000);
  });

  it("reads and writes datetime-local values as WIB", () => {
    expect(parseWibDateTime("2026-12-15T10:00")?.toISOString()).toBe("2026-12-15T03:00:00.000Z");
    expect(parseWibDateTime("2026-12-15 10:00")).toBeNull();
    expect(parseWibDateTime("2026-02-30T10:00")).toBeNull();
    expect(toWibDateTimeInput(new Date("2026-12-15T03:00:00Z"))).toBe("2026-12-15T10:00");
  });
});
