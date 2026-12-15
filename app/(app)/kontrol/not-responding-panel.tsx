"use client"

import { useActionState, useState } from "react"

import { FormMessage } from "@/components/forms/form-message"
import { Button } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import type { FormState } from "@/lib/server/forms"

import { respondAgainAction, stopRespondingAction } from "./actions"

type StoreOption = { code: string; name: string }

/** Simulator scenario "a Store stops responding / responds again" (user story 37). */
export function NotRespondingScenarioPanel({ stores, silent }: { stores: StoreOption[]; silent: StoreOption[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(stopRespondingAction, {})
  const choices = stores.filter((s) => !silent.some((x) => x.code === s.code))
  const [storeCode, setStoreCode] = useState("")
  const chosen = choices.some((s) => s.code === storeCode) ? storeCode : (choices[0]?.code ?? "")

  return (
    <Panel
      title="Skenario: toko tidak merespons"
      description="Sistem toko simulasi menolak semua permintaan sampai dipulihkan. Tarikan gagal, dan cek toko telat setelah lebih dari 2 jam membuka periode telat."
    >
      <form action={action} className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <SelectField
            label="Toko"
            name="storeCode"
            value={chosen}
            onValueChange={setStoreCode}
            triggerClassName="w-[260px]"
            options={choices.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` }))}
          />
          <Button type="submit" disabled={pending || choices.length === 0}>
            Hentikan respons
          </Button>
        </div>
      </form>
      {silent.length > 0 && (
        <DataTable<StoreOption>
          rows={silent}
          rowKey={(s) => s.code}
          minWidth={420}
          columns={[
            { key: "store", header: "Toko tidak merespons", rowHeader: true, cell: (s) => <CellTitle title={s.name} meta={s.code} /> },
            {
              key: "resume",
              header: <span className="sr-only">Aksi</span>,
              align: "right",
              cell: (s) => (
                <form action={respondAgainAction}>
                  <input type="hidden" name="storeCode" value={s.code} />
                  <Button type="submit" variant="outline" size="sm">
                    Merespons lagi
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
