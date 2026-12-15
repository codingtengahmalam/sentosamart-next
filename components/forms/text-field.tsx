import type { ComponentProps, ReactNode } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** A labelled input with an optional hint; marks itself invalid when `invalid`. */
export function TextField({
  label,
  hint,
  invalid,
  id,
  name,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: ReactNode; invalid?: boolean; name: string }) {
  const inputId = id ?? name
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <Input id={inputId} name={name} aria-invalid={invalid || undefined} {...props} />
      {hint && <p className="text-xs leading-4 text-content-tertiary">{hint}</p>}
    </div>
  )
}
