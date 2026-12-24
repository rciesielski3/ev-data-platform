import { afterEach, describe, expect, it, vi } from "vitest";

import { isCronAuthorized } from "./authorize";

const requestWith = (authorization?: string) =>
  new Request("https://example.com/api/cron/x", {
    headers: authorization ? { authorization } : {},
  });

describe("isCronAuthorized", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts the matching bearer token", () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("NODE_ENV", "production");

    expect(isCronAuthorized(requestWith("Bearer s3cret"))).toBe(true);
  });

  it("rejects a wrong, missing or different-length token", () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("NODE_ENV", "production");

    expect(isCronAuthorized(requestWith("Bearer nope!!"))).toBe(false);
    expect(isCronAuthorized(requestWith("Bearer s3cret-and-more"))).toBe(false);
    expect(isCronAuthorized(requestWith())).toBe(false);
  });

  it("fails closed in production when CRON_SECRET is unset or empty", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "");

    expect(isCronAuthorized(requestWith())).toBe(false);
    expect(isCronAuthorized(requestWith("Bearer "))).toBe(false);
  });

  it("allows unauthenticated calls outside production when no secret is set", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CRON_SECRET", "");

    expect(isCronAuthorized(requestWith())).toBe(true);
  });
});
