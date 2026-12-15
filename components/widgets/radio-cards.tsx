"use client"

import type { ReactNode } from "react"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"

export type RadioCardOption = { value: string; label: ReactNode; description?: ReactNode }

/**
 * Radio choices. `cards` draws each option as a bordered card that turns
 * brand-subtle when chosen (Buat laporan PDF > Cakupan); `plain` is a simple
 * list with optional sub-lines (export format, Jadwal > Cakupan).
 */
export function RadioCards({
  options,
  value,
  defaultValue,
  onValueChange,
  label,
  variant = "cards",
  name,
}: {
  options: RadioCardOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  label?: string
  variant?: "cards" | "plain"
  name?: string
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      {label && <legend className="pb-2 font-medium">{label}</legend>}
      <RadioGroup
        name={name}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => onValueChange?.(String(next))}
        className={variant === "cards" ? "gap-2" : "gap-2.5"}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5",
              variant === "cards" &&
                "min-h-10 items-center rounded-lg border border-stroke bg-surface px-3 py-2.5 hover:bg-page has-data-checked:border-brand has-data-checked:bg-brand-subtle",
            )}
          >
            <RadioGroupItem value={option.value} className={variant === "plain" ? "mt-0.5" : undefined} />
            <span className="flex flex-col">
              <span className={variant === "plain" ? "font-medium" : undefined}>
                {option.label}
              </span>
              {option.description && (
                <span className="text-xs leading-4 text-content-secondary">
                  {option.description}
                </span>
              )}
            </span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}
