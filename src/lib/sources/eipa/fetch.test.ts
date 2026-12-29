import { afterEach, describe, expect, it, vi } from "vitest";

import { getEipaExportKey } from "./fetch";

describe("getEipaExportKey", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the configured key", () => {
    vi.stubEnv("EIPA_EXPORT_KEY", "own-key");

    expect(getEipaExportKey()).toBe("own-key");
  });

  it("falls back to the public key when the variable is empty", () => {
    vi.stubEnv("EIPA_EXPORT_KEY", "");

    expect(getEipaExportKey()).toBeTruthy();
  });
});
