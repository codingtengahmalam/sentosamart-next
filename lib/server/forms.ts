import "server-only";

import { NotFoundError, ValidationError } from "@/lib/monitoring/errors";

/** What a form's server action returns: an error for a field, or a notice. */
export type FormState = { error?: string; field?: string; notice?: string };

/**
 * Turns a refused service call into form state. Anything else is a bug and
 * is rethrown, so it reaches the error page and the log.
 */
export function formFailure(error: unknown): FormState {
  if (error instanceof ValidationError) return { error: error.message, field: error.field };
  if (error instanceof NotFoundError) return { error: "Data tidak ditemukan." };
  throw error;
}

/** A positive integer form field, or null. */
export function idField(form: FormData, name: string): number | null {
  const value = Number(form.get(name));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** A text form field, "" when missing. */
export function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
