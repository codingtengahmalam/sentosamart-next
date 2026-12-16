import { describe, expect, it } from "vitest";

import { signPrintToken, verifyPrintToken, type PrintRequest } from "./print-token";

const SECRET = "test-secret-that-is-at-least-32-characters-long";
const NOW = new Date("2026-12-15T03:00:00Z");
const REQUEST: PrintRequest = {
  scope: { kind: "region", regionId: 2 },
  range: { from: "2026-12-01", to: "2026-12-14" },
  generatedBy: "Dewi Lestari",
  generatedAt: NOW.getTime(),
};

describe("The print page token", () => {
  it("carries a Report request for a short while, and nothing once changed, expired or signed with another secret", () => {
    const token = signPrintToken(REQUEST, SECRET, NOW);
    expect(verifyPrintToken(token, SECRET, new Date(NOW.getTime() + 60_000))).toEqual(REQUEST);

    expect(verifyPrintToken(token, SECRET, new Date(NOW.getTime() + 5 * 60_000))).toBeNull();
    expect(verifyPrintToken(token, "another-secret-that-is-at-least-32-characters", NOW)).toBeNull();
    const [body, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), scope: { kind: "all" } })).toString("base64url");
    expect(verifyPrintToken(`${forged}.${signature}`, SECRET, NOW)).toBeNull();
    for (const junk of ["", "abc", "a.b", `${body}.`, `.${signature}`]) expect(verifyPrintToken(junk, SECRET, NOW)).toBeNull();
  });
});
