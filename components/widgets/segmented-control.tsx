"use client"

import Link from "next/link"

import { cn } from "@/lib/utils"

export type SegmentOption = { value: string; label: string; href?: string }

const segment =
  "-ml-px inline-flex h-10 items-center justify-center border border-stroke bg-surface px-3 text-sm font-semibold whitespace-nowrap text-content transition-colors first:ml-0 first:rounded-l-button last:rounded-r-button hover:bg-page focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-content aria-pressed:bg-content aria-pressed:text-surface aria-[current=page]:border-content aria-[current=page]:bg-content aria-[current=page]:text-surface"

/**
 * Button group with one pressed segment ("Hari ini / 7 hari / 30 hari",
 * "Harian / Mingguan / Bulanan"). Options with `href` render as links,
 * so a period switch can live in the URL.
 */
export function SegmentedControl({
  options,
  value,
  onValueChange,
  label,
  className,
}: {
  options: SegmentOption[]
  value: string
  onValueChange?: (value: string) => void
  /** Accessible name of the group, e.g. "Periode". */
  label: string
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex", className)}>
      {options.map((option) =>
        option.href ? (
          <Link
            key={option.value}
            href={option.href}
            aria-current={option.value === value ? "page" : undefined}
            className={segment}
          >
            {option.label}
          </Link>
        ) : (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onValueChange?.(option.value)}
            className={segment}
          >
            {option.label}
          </button>
        ),
      )}
    </div>
  )
}
