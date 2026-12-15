import { readConfig } from "@/lib/config";
import { NotFoundError, ValidationError } from "@/lib/monitoring/errors";
import {
  RangeTooLongError,
  reportFileName,
  resolveReportScope,
  validateReportRange,
  type ReportScope,
} from "@/lib/monitoring/reports";
import { renderReportPdf } from "@/lib/reports/pdf";
import { signPrintToken } from "@/lib/reports/print-token";
import { appContext } from "@/lib/server/context";
import { getCurrentUser } from "@/lib/server/session";

const notFound = () => Response.json({ error: "Tidak ditemukan" }, { status: 404 });

/** The builder's form: `cakupan` semua | wilayah | toko, `wilayah` or `toko`, and `dari`/`sampai`. */
function scopeOf(form: FormData): ReportScope | null {
  const id = (name: string) => Number(form.get(name));
  switch (form.get("cakupan")) {
    case "semua":
      return { kind: "all" };
    case "wilayah":
      return Number.isSafeInteger(id("wilayah")) ? { kind: "region", regionId: id("wilayah") } : null;
    case "toko":
      return Number.isSafeInteger(id("toko")) ? { kind: "store", storeId: id("toko") } : null;
    default:
      return null;
  }
}

/**
 * "Buat PDF": checks the scope against the user's Location Scope and the
 * range, then has Chromium print the internal print page with a signed token.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return notFound();
  const form = await request.formData();
  const scope = scopeOf(form);
  if (!scope) return Response.json({ error: "Pilih cakupan laporan." }, { status: 400 });
  const config = readConfig();
  const now = new Date();
  const ctx = appContext();
  try {
    const resolved = await resolveReportScope(ctx, user, scope);
    const range = validateReportRange({ from: String(form.get("dari") ?? ""), to: String(form.get("sampai") ?? "") }, now);
    const token = signPrintToken({ scope, range, generatedBy: user.name, generatedAt: now.getTime() }, config.authSecret, now);
    const pdf = await renderReportPdf(
      { url: `${config.internalUrl}/internal/report-print?token=${encodeURIComponent(token)}` },
      { executablePath: config.chromiumExecutablePath },
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${reportFileName(resolved.label, range)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    if (error instanceof ValidationError) {
      return Response.json(
        { error: error.message, code: error instanceof RangeTooLongError ? "range_too_long" : "invalid" },
        { status: 400 },
      );
    }
    console.error("PDF Report failed", error);
    return Response.json({ error: "Server tidak bisa membuat PDF saat ini. Coba lagi sebentar lagi." }, { status: 500 });
  }
}
