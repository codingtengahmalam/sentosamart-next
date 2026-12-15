"use client"

import { CalendarIcon } from "lucide-react"
import { useId, useState } from "react"
import { id as idLocale } from "react-day-picker/locale"

import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/** A Business Day as `YYYY-MM-DD`; no time and no zone. */
export type DayString = string

export type DayRange = { from?: DayString; to?: DayString }

function toDate(day: DayString | undefined): Date | undefined {
  if (!day) return undefined
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d)
}

function toDay(date: Date): DayString {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** `01/12/2026`, as the date fields in the design. */
function display(day: DayString | undefined): string {
  if (!day) return "dd/mm/yyyy"
  const [y, m, d] = day.split("-")
  return `${d}/${m}/${y}`
}

function DateField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string
  value?: DayString
  onChange: (day: DayString) => void
  min?: DayString
  max?: DayString
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const selected = toDate(value)
  const disabled = [
    ...(min ? [{ before: toDate(min)! }] : []),
    ...(max ? [{ after: toDate(max)! }] : []),
  ]
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-stroke bg-surface px-3 text-left tabular-nums focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className={value ? "text-content" : "text-content-tertiary"}>
            {display(value)}
          </span>
          <CalendarIcon aria-hidden className="size-4 text-content" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            locale={idLocale}
            selected={selected}
            defaultMonth={selected}
            disabled={disabled}
            onSelect={(date) => {
              if (!date) return
              onChange(toDay(date))
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

/**
 * "Dari" and "Sampai" date fields with a calendar popover.
 * Values are Business Days (`YYYY-MM-DD`); `min`/`max` bound both fields,
 * e.g. to the history we hold.
 */
export function DateRangeInputs({
  value,
  onValueChange,
  min,
  max,
  fromLabel = "Dari",
  toLabel = "Sampai",
}: {
  value: DayRange
  onValueChange: (range: DayRange) => void
  min?: DayString
  max?: DayString
  fromLabel?: string
  toLabel?: string
}) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <DateField
        label={fromLabel}
        value={value.from}
        min={min}
        max={value.to ?? max}
        onChange={(from) => onValueChange({ ...value, from })}
      />
      <DateField
        label={toLabel}
        value={value.to}
        min={value.from ?? min}
        max={max}
        onChange={(to) => onValueChange({ ...value, to })}
      />
    </div>
  )
}
