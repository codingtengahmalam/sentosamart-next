import { LogoLockup } from "@/components/shell/logo"

/** Centred card on the page background, for login and set-password. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-page px-4 py-12">
      <div className="flex w-full max-w-[400px] flex-col gap-6">
        <LogoLockup className="px-0" />
        <div className="flex flex-col gap-5 rounded-lg border border-stroke bg-surface p-6">
          {children}
        </div>
        <p className="text-center text-xs leading-4 text-content-tertiary">
          Akun dibuat oleh Admin. Tidak ada pendaftaran mandiri.
        </p>
      </div>
    </main>
  )
}
