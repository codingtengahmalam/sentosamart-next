import { parseWibDateTime } from "@/lib/business-day";
import { readConfig } from "@/lib/config";
import { pullEverything, pullMembers, pullSales, pullStock, type PullKind, type PullProgress, type PullTarget } from "@/lib/monitoring/pulls";
import { appContext } from "@/lib/server/context";
import { getCurrentUser } from "@/lib/server/session";

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

const PULLS = { sales: pullSales, stock: pullStock, members: pullMembers } as const;

/**
 * Runs a Pull (sales, stock, Members, or all three in turn) from the control page and streams its
 * progress as newline-delimited JSON (one PullProgress per line), so the page
 * can show each Store's result and the 90-day history as it comes in.
 */
export async function POST(request: Request) {
  if (!readConfig().simulatorEnabled) return notFound();
  const user = await getCurrentUser();
  if (user?.role !== "admin") return notFound();
  // JSON only and same-site only: a cross-site form cannot start a Pull.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Kirim sebagai JSON" }, { status: 415 });
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return Response.json({ error: "Ditolak" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    referenceTime?: string;
    storeId?: string;
  } | null;
  const kind = body?.kind;
  if (kind !== "sales" && kind !== "stock" && kind !== "members" && kind !== "all") return Response.json({ error: "Jenis tarikan tidak dikenal" }, { status: 400 });
  const referenceTime = parseWibDateTime(body?.referenceTime ?? "");
  if (!referenceTime) return Response.json({ error: "Isi waktu acuan yang valid" }, { status: 400 });
  const storeId = Number(body?.storeId);
  const target: PullTarget = body?.storeId === "all" ? { allStores: true } : { storeId };
  if (!("allStores" in target) && !(Number.isSafeInteger(storeId) && storeId > 0)) {
    return Response.json({ error: "Pilih toko" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: PullProgress | { phase: "kind"; kind: PullKind } | { phase: "error"; error: string }) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        if (kind === "all") {
          await pullEverything(appContext(), target, referenceTime, {
            onProgress: send,
            onKind: (k) => send({ phase: "kind", kind: k }),
          });
        } else {
          send({ phase: "kind", kind });
          await PULLS[kind](appContext(), target, referenceTime, { onProgress: send });
        }
      } catch (error) {
        send({ phase: "error", error: error instanceof Error ? error.message : String(error) });
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
