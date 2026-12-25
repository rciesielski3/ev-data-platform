import { describe, expect, it } from "vitest";

import { securityHeaders } from "./headers";

const valueOf = (key: string) =>
  securityHeaders.find((header) => header.key === key)?.value;

describe("securityHeaders", () => {
  it("sets the baseline hardening headers", () => {
    expect(valueOf("Strict-Transport-Security")).toMatch(/max-age=\d+/);
    expect(valueOf("X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("enforces only frame-ancestors and keeps the full CSP report-only", () => {
    expect(valueOf("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(valueOf("Content-Security-Policy-Report-Only")).toContain(
      "default-src 'self'",
    );
  });

  it("allows the map tiles and analytics the site loads", () => {
    const csp = valueOf("Content-Security-Policy-Report-Only") ?? "";

    expect(csp).toContain("https://*.tile.openstreetmap.org");
    expect(csp).toContain("https://www.googletagmanager.com");
    expect(csp).toContain("https://nominatim.openstreetmap.org");
  });
});
