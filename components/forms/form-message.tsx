import { InlineBanner } from "@/components/widgets/inline-banner"

/** The error or notice a form action returned, as an inline banner. */
export function FormMessage({ state }: { state: { error?: string; notice?: string } }) {
  if (state.error) return <InlineBanner tone="negative" icon={null} title={state.error} />
  if (state.notice) return <InlineBanner tone="positive" icon={null} title={state.notice} />
  return null
}
