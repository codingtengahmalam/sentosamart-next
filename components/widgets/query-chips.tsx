"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { FilterChips } from "@/components/widgets/filter-chips"

/**
 * Filter chips that set one query parameter. The first option's value means
 * "no filter" and removes the parameter, along with any page number.
 */
export function QueryChips({
  label,
  param,
  options,
  value,
}: {
  label: string
  param: string
  options: { value: string; label: string }[]
  value: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  return (
    <FilterChips
      label={label}
      options={options}
      value={value}
      onValueChange={(next) => {
        const query = new URLSearchParams(searchParams.toString())
        query.delete("halaman")
        if (next === options[0]?.value) query.delete(param)
        else query.set(param, next)
        const text = query.toString()
        router.push(text ? `${pathname}?${text}` : pathname)
      }}
    />
  )
}
