/**
 * Business Day arithmetic (ADR 0003): a calendar day in WIB, written as
 * `YYYY-MM-DD`. WIB is UTC+7 all year, so a fixed offset is exact.
 */

export type BusinessDay = string;

const WIB_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** The Business Day an instant falls in. */
export function businessDayOf(instant: Date): BusinessDay {
  return new Date(instant.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** 00:00 WIB of a Business Day, as an instant. */
export function startOfBusinessDay(day: BusinessDay): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - WIB_OFFSET_MS);
}

/** The Business Day `days` after (or before, when negative) another. */
export function addBusinessDays(day: BusinessDay, days: number): BusinessDay {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(day: BusinessDay): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Every Business Day from `from` to `to`, both included. */
export function businessDaysBetween(from: BusinessDay, to: BusinessDay): BusinessDay[] {
  const days: BusinessDay[] = [];
  for (let day = from; day <= to; day = addBusinessDays(day, 1)) days.push(day);
  return days;
}

/** Milliseconds since 00:00 WIB of the instant's Business Day. */
export function timeOfBusinessDay(instant: Date): number {
  return (instant.getTime() + WIB_OFFSET_MS) % DAY_MS;
}

/** `2026-12-15T09:30` (a `datetime-local` value) read as WIB. Null when malformed. */
export function parseWibDateTime(value: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;
  const [, day, hours, minutes, seconds = "0"] = match;
  const instant = new Date(
    startOfBusinessDay(day).getTime() + ((+hours * 60 + +minutes) * 60 + +seconds) * 1000,
  );
  return Number.isNaN(instant.getTime()) || businessDayOf(instant) !== day ? null : instant;
}

/** An instant as a WIB `datetime-local` value, to the minute. */
export function toWibDateTimeInput(instant: Date): string {
  return new Date(instant.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 16);
}
