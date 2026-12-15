import { NotFoundCard } from "@/components/widgets/not-found-card"

/**
 * Missing and out-of-scope pages look the same (board 15, neutral copy).
 * Rendered inside the signed-in shell.
 */
export default function SignedInNotFound() {
  return <NotFoundCard homeHref="/" homeLabel="Kembali ke halaman awal" />
}
