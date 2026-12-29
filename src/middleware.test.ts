import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { middleware } from "@/middleware";

const request = (path: string, password?: string) =>
  new NextRequest(`https://evsource.pl${path}`, {
    headers: password === undefined ? {} : { authorization: `Basic ${btoa(`admin:${password}`)}` },
  });

describe("middleware dashboard protection", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("asks for a password on dashboard pages", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "correct");

    for (const response of [
      middleware(request("/dashboard/seo")),
      middleware(request("/dashboard/seo", "wrong")),
    ]) {
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Basic");
    }
  });

  it("lets the right password through", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "correct");

    expect(middleware(request("/dashboard/seo", "correct")).status).toBe(200);
  });

  it("stays closed when no password is configured", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "");

    expect(middleware(request("/dashboard/seo", "")).status).toBe(401);
  });

  it("leaves public pages open", () => {
    expect(middleware(request("/trends")).status).toBe(200);
  });
});
