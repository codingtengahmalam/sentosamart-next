"use client"

import { useEffect } from "react"

import { Button } from "@/components/ui/button"
import { Panel } from "@/components/widgets/panel"
import { ErrorState } from "@/components/widgets/states"

/** A page that failed to load (board 16): "Data gagal dimuat" with a retry. */
export default function SignedInError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error])
  return (
    <Panel>
      <ErrorState
        title="Data gagal dimuat"
        description="Server tidak merespons. Coba lagi sebentar lagi."
        retry={
          <Button variant="outline" onClick={() => retry()}>
            Coba lagi
          </Button>
        }
      />
    </Panel>
  )
}
