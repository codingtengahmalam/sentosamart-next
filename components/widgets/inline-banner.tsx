import {
  CircleAlertIcon,
  CircleCheckIcon,
  FileXIcon,
  InfoIcon,
  type LucideIcon,
} from "lucide-react"
import type { ReactNode } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { Tone } from "@/components/widgets/tone"
import { cn } from "@/lib/utils"

const STYLE: Record<Tone, string> = {
  info: "border-info bg-info-bg text-info",
  positive: "border-positive bg-positive-bg text-positive",
  warning: "border-warning-solid bg-warning-bg text-warning",
  negative: "border-negative-solid bg-negative-bg text-negative",
}

const ICON: Record<Tone, LucideIcon> = {
  info: InfoIcon,
  positive: CircleCheckIcon,
  warning: CircleAlertIcon,
  negative: FileXIcon,
}

/**
 * Inline banner (docs/design: .nb-alert): coloured title, body in normal text.
 * E.g. "3 toko telat lebih dari 2 jam", "Laporan gagal dibuat".
 */
export function InlineBanner({
  tone,
  title,
  children,
  icon,
  action,
  className,
}: {
  tone: Tone
  title: ReactNode
  children?: ReactNode
  /** Pass `null` to hide the icon. */
  icon?: LucideIcon | null
  /** Buttons under the text, e.g. "Unduh". */
  action?: ReactNode
  className?: string
}) {
  const Icon = icon === undefined ? ICON[tone] : icon
  return (
    <Alert
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3.5 py-3 text-sm leading-5",
        STYLE[tone],
        className,
      )}
    >
      {Icon && <Icon aria-hidden className="mt-0 size-5 shrink-0" />}
      <div className="flex min-w-0 flex-col gap-0.5">
        <AlertTitle className="font-semibold">{title}</AlertTitle>
        {children && (
          <AlertDescription className="text-sm text-content [&_a]:font-semibold [&_a]:text-brand">
            {children}
          </AlertDescription>
        )}
        {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
      </div>
    </Alert>
  )
}
