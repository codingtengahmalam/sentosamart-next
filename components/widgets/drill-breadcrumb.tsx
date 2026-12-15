import Link from "next/link"
import { Fragment } from "react"

/** Drill-down trail: "Semua wilayah › Jabodetabek › SM Bekasi Timur". The last step is the current level. */
export function DrillBreadcrumb({ steps }: { steps: { label: string; href?: string }[] }) {
  return (
    <nav
      aria-label="Jejak drill-down"
      className="flex flex-wrap items-center gap-1.5 text-[13px]"
    >
      {steps.map((step, i) => {
        const last = i === steps.length - 1
        return (
          <Fragment key={`${step.label}-${i}`}>
            {i > 0 && (
              <span aria-hidden className="text-content-tertiary">
                ›
              </span>
            )}
            {last || !step.href ? (
              <span
                aria-current={last ? "page" : undefined}
                className={last && i > 0 ? "font-semibold" : "font-semibold text-brand"}
              >
                {step.label}
              </span>
            ) : (
              <Link href={step.href} className="py-1 text-brand hover:text-brand-hover">
                {step.label}
              </Link>
            )}
          </Fragment>
        )
      })}
    </nav>
  )
}
