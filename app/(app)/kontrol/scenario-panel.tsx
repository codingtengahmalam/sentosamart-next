"use client"

import { useActionState, useState } from "react"

import { FormMessage } from "@/components/forms/form-message"
import { Button } from "@/components/ui/button"
import { CellTitle, DataTable } from "@/components/widgets/data-table"
import { Panel } from "@/components/widgets/panel"
import { SelectField } from "@/components/widgets/select-field"
import type { FormState } from "@/lib/server/forms"

import { clearOutOfStockAction, forceOutOfStockAction } from "./actions"

type StoreOption = { code: string; name: string; products: { code: string; name: string }[] }

export type ActiveOutOfStock = { storeCode: string; storeName: string; productCode: string; productName: string }

/** Simulator scenario "a product goes out of stock" (user story 35), with a way to restock it. */
export function OutOfStockScenarioPanel({ stores, active }: { stores: StoreOption[]; active: ActiveOutOfStock[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(forceOutOfStockAction, {})
  const [storeCode, setStoreCode] = useState(stores.find((s) => s.products.length > 0)?.code ?? "")
  const products = stores.find((s) => s.code === storeCode)?.products ?? []
  const [productCode, setProductCode] = useState("")
  const product = products.some((p) => p.code === productCode) ? productCode : (products[0]?.code ?? "")

  return (
    <Panel
      title="Skenario: produk habis"
      description="Kosongkan stok satu produk di sistem toko simulasi. Tarikan stok berikutnya membuka stockout dan mengirim alert ke regional manager."
    >
      <form action={action} className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <SelectField
            label="Toko"
            name="storeCode"
            value={storeCode}
            onValueChange={setStoreCode}
            triggerClassName="w-[240px]"
            options={stores.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` }))}
          />
          {products.length > 0 ? (
            <SelectField
              label="Produk yang dijual toko ini"
              name="productCode"
              value={product}
              onValueChange={setProductCode}
              triggerClassName="w-[300px]"
              options={products.map((p) => ({ value: p.code, label: `${p.name} (${p.code})` }))}
            />
          ) : (
            <p className="pb-2 text-content-secondary">Tarik stok toko ini dulu: produknya baru dikenal setelah tarikan stok.</p>
          )}
          <Button type="submit" disabled={pending || products.length === 0}>
            Kosongkan stok
          </Button>
        </div>
      </form>
      {active.length > 0 && (
        <DataTable<ActiveOutOfStock>
          rows={active}
          rowKey={(a) => `${a.storeCode}|${a.productCode}`}
          minWidth={520}
          columns={[
            {
              key: "product",
              header: "Produk dikosongkan",
              rowHeader: true,
              cell: (a) => <CellTitle title={a.productName} meta={a.productCode} />,
            },
            { key: "store", header: "Toko", cell: (a) => a.storeName },
            {
              key: "clear",
              header: <span className="sr-only">Aksi</span>,
              align: "right",
              cell: (a) => (
                <form action={clearOutOfStockAction}>
                  <input type="hidden" name="storeCode" value={a.storeCode} />
                  <input type="hidden" name="productCode" value={a.productCode} />
                  <Button type="submit" variant="outline" size="sm">
                    Isi ulang stok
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
