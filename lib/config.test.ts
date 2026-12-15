import { describe, expect, it } from "vitest";

import { readConfig } from "./config";

const base = { NODE_ENV: "production", BETTER_AUTH_SECRET: "a".repeat(32) } as NodeJS.ProcessEnv;

describe("readConfig", () => {
  it("signs PDF print tokens with REPORT_SIGNING_KEY, or the auth secret without one", () => {
    expect(readConfig(base).reportSigningKey).toBe("a".repeat(32));
    expect(readConfig({ ...base, REPORT_SIGNING_KEY: "k".repeat(32) }).reportSigningKey).toBe("k".repeat(32));
  });

  it("lets the server reach itself on INTERNAL_BASE_URL, defaulting to the public URL", () => {
    expect(readConfig({ ...base, BETTER_AUTH_URL: "https://demo.example.com" }).internalUrl).toBe("https://demo.example.com");
    expect(
      readConfig({ ...base, BETTER_AUTH_URL: "https://demo.example.com", INTERNAL_BASE_URL: "http://127.0.0.1:3000" }).internalUrl,
    ).toBe("http://127.0.0.1:3000");
  });
});
