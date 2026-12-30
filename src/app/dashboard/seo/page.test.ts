import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { React?: typeof React }).React = React;

const mocks = vi.hoisted(() => ({
  globalGet: vi.fn(),
  daily: vi.fn(),
  snapshot: vi.fn(),
  pageQueries: vi.fn(),
}));

vi.mock("@vercel/global-config", () => ({ get: mocks.globalGet }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    gscDailyTotal: { findMany: mocks.daily },
    gscSnapshot: { findFirst: mocks.snapshot },
    gscPageQuery: { findMany: mocks.pageQueries },
  },
}));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async () => (key: string) => key,
}));

import { resetBudgetLevelCache } from "@/lib/budget/budget-level";

import SEODashboardPage from "./page";

const render = async (level: string) => {
  resetBudgetLevelCache();
  mocks.globalGet.mockResolvedValue({ level });
  await SEODashboardPage();
};

describe("SEO dashboard under the budget guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GLOBAL_CONFIG", "https://example.test/x?token=t");
    vi.stubEnv("GOOGLE_GSC_SITE_URL", "sc-domain:example.test");
    mocks.daily.mockResolvedValue([]);
    mocks.snapshot.mockResolvedValue(null);
    mocks.pageQueries.mockResolvedValue([]);
  });

  it("reads only the daily totals when saving", async () => {
    await render("saving");

    expect(mocks.daily).toHaveBeenCalled();
    expect(mocks.snapshot).not.toHaveBeenCalled();
    expect(mocks.pageQueries).not.toHaveBeenCalled();
  });

  it("reads nothing when frozen", async () => {
    await render("frozen");

    expect(mocks.daily).not.toHaveBeenCalled();
    expect(mocks.snapshot).not.toHaveBeenCalled();
    expect(mocks.pageQueries).not.toHaveBeenCalled();
  });
});
