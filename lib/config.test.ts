import { describe, expect, it } from "vitest";

import { readConfig } from "./config";

const base = { NODE_ENV: "production", BETTER_AUTH_SECRET: "a".repeat(32) } as NodeJS.ProcessEnv;

describe("readConfig", () => {
  it("lets the server reach itself on INTERNAL_BASE_URL, defaulting to the public URL", () => {
    expect(readConfig({ ...base, BETTER_AUTH_URL: "https://demo.example.com" }).internalUrl).toBe("https://demo.example.com");
    expect(
      readConfig({ ...base, BETTER_AUTH_URL: "https://demo.example.com", INTERNAL_BASE_URL: "http://127.0.0.1:3000" }).internalUrl,
    ).toBe("http://127.0.0.1:3000");
  });

  it("refuses the committed demo simulator token in production", () => {
    const on = { ...base, SIMULATOR_ENABLED: "true" } as NodeJS.ProcessEnv;
    expect(() => readConfig(on)).toThrow(/SIMULATOR_ACCESS_TOKEN/);
    expect(readConfig({ ...on, SIMULATOR_ACCESS_TOKEN: "t".repeat(24) }).simulatorAccessToken).toBe("t".repeat(24));
    expect(readConfig({ ...on, NODE_ENV: "development" }).simulatorEnabled).toBe(true);
  });
});
