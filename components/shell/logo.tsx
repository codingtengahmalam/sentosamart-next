import { cn } from "@/lib/utils"

/** Logo option C, "Monogram S" (docs/design/05-logo-sentosa-mart.png). */
export function LogoMark({
  className,
  inverted = false,
}: {
  className?: string
  /** White disc with a teal S, for use on a brand-coloured background. */
  inverted?: boolean
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("size-9 shrink-0", className)}
      role="img"
      aria-label="Sentosa Mart"
    >
      <rect width="48" height="48" rx="24" fill={inverted ? "#ffffff" : "var(--brand)"} />
      <path
        d="M31 15.5c-1.6-1.6-4-2.5-7-2.5-4.4 0-7.5 2.4-7.5 5.8 0 7.4 15 4.2 15 11.4 0 3.6-3.3 5.8-7.8 5.8-3.2 0-5.9-1-7.7-2.8"
        fill="none"
        stroke={inverted ? "var(--brand)" : "#ffffff"}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle cx="33.5" cy="14" r="2.6" fill="var(--logo-accent)" />
    </svg>
  )
}

/** Mark plus "Sentosa Mart / Back office", as in the sidebar header. */
export function LogoLockup({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5 px-2.5", className)}>
      <LogoMark />
      <div className="flex flex-col">
        <span className="text-sm leading-5 font-semibold">Sentosa Mart</span>
        <span className="text-xs leading-4 text-content-tertiary">Back office</span>
      </div>
    </div>
  )
}
