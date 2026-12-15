"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { SelectField, type SelectOption } from "@/components/widgets/select-field"

/**
 * An inline select that sets one query parameter ("Status [Semua status]").
 * The first option's value means "no filter" and removes the parameter.
 */
export function QuerySelect({
  label,
  param,
  options,
  value,
  triggerClassName,
}: {
  label: string
  param: string
  options: SelectOption[]
  value: string
  triggerClassName?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  return (
    <SelectField
      inline
      label={label}
      value={value}
      triggerClassName={triggerClassName}
      options={options}
      onValueChange={(next) => {
        const query = new URLSearchParams(searchParams.toString())
        if (next === options[0]?.value) query.delete(param)
        else query.set(param, next)
        const text = query.toString()
        router.push(text ? `${pathname}?${text}` : pathname)
      }}
    />
  )
}
