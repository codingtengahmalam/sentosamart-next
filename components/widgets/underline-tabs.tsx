"use client"

import type { ReactNode } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

/** Underlined tabs (Stok: "Stok habis (27) / Kedaluwarsa dalam 7 hari / …"). */
export function UnderlineTabs({
  tabs,
  defaultValue,
  value,
  onValueChange,
  label,
}: {
  tabs: { value: string; label: ReactNode; content: ReactNode }[]
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  label: string
}) {
  return (
    <Tabs
      defaultValue={defaultValue ?? tabs[0]?.value}
      value={value}
      onValueChange={(next) => onValueChange?.(String(next))}
      className="gap-4"
    >
      <TabsList
        variant="line"
        aria-label={label}
        className="h-auto! w-full justify-start gap-1 border-b border-stroke p-0"
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="-mb-px h-auto flex-none rounded-none border-0 border-b-2 border-transparent px-3.5 py-2.5 text-sm font-semibold text-content-secondary after:hidden hover:text-content data-active:border-brand data-active:text-brand"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value}>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  )
}
