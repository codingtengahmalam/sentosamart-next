import "server-only";

import { notFound } from "next/navigation";

import { NotFoundError } from "@/lib/monitoring/errors";
import type { LocationFilter } from "@/lib/monitoring/scope";

type Params = Record<string, string | string[] | undefined>;

const id = (value: string | string[] | undefined) => (typeof value === "string" ? Number(value) : undefined);

/** `?wilayah=` and `?toko=` as a location filter. A malformed id is kept, so the read answers not found. */
export function locationParams(params: Params): LocationFilter {
  return { regionId: id(params.wilayah), storeId: id(params.toko) };
}

/** Awaits a scoped read; an out-of-scope or missing record becomes the not-found page. */
export async function orNotFound<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
