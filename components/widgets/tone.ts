/** The design's semantic colours. */
export type Tone = "positive" | "warning" | "negative" | "info"

export const TONE_TEXT: Record<Tone, string> = {
  positive: "text-positive",
  warning: "text-warning",
  negative: "text-negative",
  info: "text-info",
}

export const TONE_BG: Record<Tone, string> = {
  positive: "bg-positive-bg",
  warning: "bg-warning-bg",
  negative: "bg-negative-bg",
  info: "bg-info-bg",
}
