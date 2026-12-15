"use client"

import { useId } from "react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

export type SelectOption = { value: string; label: string }

/**
 * A select with its label. `inline` puts the label to the left in muted text,
 * as in page headers ("Wilayah [Semua wilayah]"); otherwise the label sits above.
 */
export function SelectField({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  inline = false,
  name,
  disabled,
  className,
  triggerClassName,
}: {
  label: string
  /** Submits the value with a form under this name. */
  name?: string
  disabled?: boolean
  options: SelectOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  inline?: boolean
  className?: string
  triggerClassName?: string
}) {
  const id = useId()
  const items = Object.fromEntries(options.map((o) => [o.value, o.label]))
  return (
    <div
      className={cn(
        inline ? "flex items-center gap-2" : "flex flex-col gap-1.5",
        className,
      )}
    >
      <label
        htmlFor={id}
        className={inline ? "text-[13px] text-content-secondary" : "font-medium"}
      >
        {label}
      </label>
      <Select
        name={name}
        disabled={disabled}
        items={items}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => {
          if (typeof next === "string") onValueChange?.(next)
        }}
      >
        <SelectTrigger id={id} className={cn("min-w-[160px]", triggerClassName)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
