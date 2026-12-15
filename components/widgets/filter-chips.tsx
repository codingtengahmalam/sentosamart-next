"use client"

import { cn } from "@/lib/utils"

/** Pill filters ("Semua / Stok habis / Penjualan turun / Data telat"); one is active. */
export function FilterChips({
  options,
  value,
  onValueChange,
  label,
  size = "md",
  className,
}: {
  options: { value: string; label: string }[]
  value: string
  onValueChange: (value: string) => void
  label: string
  /** `sm` for the compact chips inside cards (board 16). */
  size?: "sm" | "md"
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onValueChange(option.value)}
          className={cn(
            "rounded-full border font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none",
            size === "md" ? "h-9 px-3 text-sm" : "h-6 px-2.5 text-xs font-medium",
            option.value === value
              ? "border-content bg-content text-surface"
              : "border-stroke bg-surface text-content hover:bg-page",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
