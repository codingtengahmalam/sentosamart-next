"use client"

import { useActionState, useState } from "react"

import { FormMessage } from "@/components/forms/form-message"
import { TextField } from "@/components/forms/text-field"
import { Button } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import { formatBusinessDay } from "@/lib/format"
import type { FormState } from "@/lib/server/forms"

import { clearSalesDropAction, dropSalesAction } from "./actions"
import { SALES_DROP_CHOICES } from "./scenarios"

type StoreOption = { code: string; name: string }
export type ActiveSalesDrop = StoreOption & { businessDay: string; multiplier: number }

/** Simulator scenario "sales drop" (user story 36). */
export function SalesDropScenarioPanel({
  stores,
  active,
  defaultDay,
}: {
  stores: StoreOption[]
  active: ActiveSalesDrop[]
  /** The Business Day of now, in WIB. */
  defaultDay: string
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(dropSalesAction, {})
  const [storeCode, setStoreCode] = useState(stores[0]?.code ?? "")

  return (
    <Panel
      title="Skenario: penjualan turun"
      description="Pada hari yang dipilih, toko simulasi hanya membuat sebagian transaksinya. Tarik penjualan mulai pukul 10.00 untuk melihat alert penjualan turun ke regional manager. Tiap toko dievaluasi sekali per hari, pada tarikan pertama mulai 10.00."
    >
      <form action={action} className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <SelectField
            label="Toko"
            name="storeCode"
            value={storeCode}
            onValueChange={setStoreCode}
            triggerClassName="w-[260px]"
            options={stores.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` }))}
          />
          <TextField
            label="Hari"
            name="businessDay"
            type="date"
            defaultValue={defaultDay}
            required
            invalid={state.field === "businessDay"}
            className="w-44"
          />
          <SelectField
            label="Penjualan turun"
            name="percent"
            defaultValue="60"
            triggerClassName="w-36"
            options={SALES_DROP_CHOICES.map((p) => ({ value: String(p), label: p === 100 ? "Berhenti total" : `${p}%` }))}
          />
          <Button type="submit" disabled={pending || stores.length === 0}>
            Turunkan penjualan
          </Button>
        </div>
      </form>
      {active.length > 0 && (
        <DataTable<ActiveSalesDrop>
          rows={active}
          rowKey={(s) => s.code}
          minWidth={520}
          columns={[
            { key: "store", header: "Toko", rowHeader: true, cell: (s) => <CellTitle title={s.name} meta={s.code} /> },
            { key: "day", header: "Hari", cell: (s) => formatBusinessDay(s.businessDay) },
            {
              key: "drop",
              header: "Penjualan",
              cell: (s) => `turun ${Math.round((1 - s.multiplier) * 100)}%`,
            },
            {
              key: "clear",
              header: <span className="sr-only">Aksi</span>,
              align: "right",
              cell: (s) => (
                <form action={clearSalesDropAction}>
                  <input type="hidden" name="storeCode" value={s.code} />
                  <Button type="submit" variant="outline" size="sm">
                    Pulihkan
                  </Button>
                </form>
              ),
            },
          ]}
        />
      )}
    </Panel>
  )
}
