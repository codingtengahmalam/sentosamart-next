import { createHmac, timingSafeEqual } from "node:crypto";

import type { ReportRange, ReportScope } from "@/lib/monitoring/reports";

/** How long Chromium has to open the print page after a Report is asked for. */
export const PRINT_TOKEN_TTL_MS = 2 * 60_000;

/** What the print page renders: a scope already checked against the asker's Location Scope. */
export type PrintRequest = {
  scope: ReportScope;
  range: ReportRange;
  generatedBy: string;
  /** Epoch milliseconds. */
  generatedAt: number;
};

type Payload = PrintRequest & { exp: number };

// A key of its own, derived from the app secret, so a print token is never a valid session signature.
const key = (secret: string) => createHmac("sha256", secret).update("sentosamart:report-print").digest();
const sign = (body: string, secret: string) => createHmac("sha256", key(secret)).update(body).digest("base64url");

/** A short-lived signed token for the internal print page (spec #1). */
export function signPrintToken(request: PrintRequest, secret: string, now: Date): string {
  const payload: Payload = { ...request, exp: now.getTime() + PRINT_TOKEN_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** The request a token carries, or null when it is malformed, forged or expired. */
export function verifyPrintToken(token: string, secret: string, now: Date): PrintRequest | null {
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { exp, ...request } = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    return typeof exp === "number" && now.getTime() <= exp ? request : null;
  } catch {
    return null;
  }
}
