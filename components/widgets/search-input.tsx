import { SearchIcon } from "lucide-react"
import type { ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Text input with a leading search icon ("Nama atau nomor HP"). */
export function SearchInput({
  className,
  "aria-label": ariaLabel = "Cari",
  ...props
}: ComponentProps<"input">) {
  return (
    <div className={cn("relative", className)}>
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-content-secondary"
      />
      <Input type="search" aria-label={ariaLabel} className="pl-9" {...props} />
    </div>
  )
}
