import type { NextRequest } from "next/server";

import type { ExportFormat } from "@/lib/exports/limits";
import { ExcelTooLargeError, exportResponse } from "@/lib/exports/write";
import { NotFoundError } from "@/lib/monitoring/errors";
import { prepareExport } from "@/lib/monitoring/exports";
import { appContext } from "@/lib/server/context";
import { getCurrentUser } from "@/lib/server/session";

const notFound = () => Response.json({ error: "Tidak ditemukan" }, { status: 404 });

/**
 * Downloads one table as Excel or CSV (`?format=xlsx|csv` plus the page's own
 * parameters), within the user's Location Scope. Anything outside it is not found.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/ekspor/[tabel]">) {
  const user = await getCurrentUser();
  if (!user) return notFound();
  const { tabel } = await ctx.params;
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const format = params.format as ExportFormat;
  if (format !== "xlsx" && format !== "csv") return Response.json({ error: "Format tidak dikenal" }, { status: 400 });
  try {
    const table = await prepareExport(appContext(), user, tabel, params, new Date());
    return exportResponse(table, format);
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    if (error instanceof ExcelTooLargeError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
