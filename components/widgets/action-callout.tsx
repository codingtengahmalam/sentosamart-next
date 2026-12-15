import Link from "next/link"
import type { ReactNode } from "react"

import { TONE_BG, TONE_TEXT, type Tone } from "@/components/widgets/tone"
import { cn } from "@/lib/utils"

/** One "Perlu tindakan" tile: a big coloured count, a sentence and a link. */
export function ActionCallout({
  tone,
  value,
  description,
  link,
}: {
  tone: Tone
  value: ReactNode
  description: ReactNode
  link?: { label: string; href: string }
}) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-lg px-4 py-3", TONE_BG[tone])}>
      <div
        className={cn(
          "text-3xl leading-9 font-bold tracking-[-0.01em] tabular-nums",
          TONE_TEXT[tone],
        )}
      >
        {value}
      </div>
      <div>{description}</div>
      {link && (
        <Link
          href={link.href}
          className="w-fit font-semibold text-brand underline underline-offset-3 hover:text-brand-hover"
        >
          {link.label}
        </Link>
      )}
    </div>
  )
}

/** Responsive row of callouts, e.g. inside a "Perlu tindakan" panel. */
export function ActionCalloutGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
      {children}
    </div>
  )
}
