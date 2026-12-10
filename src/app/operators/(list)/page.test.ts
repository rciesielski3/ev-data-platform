import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "./page";

vi.mock("@/lib/db/cached-queries", () => ({
  getOperatorIntelligenceRows: vi.fn(),
  getOperatorPages: vi.fn(),
}));

const metadataFor = (page?: string | string[]) =>
  generateMetadata({ searchParams: Promise.resolve({ page }) });

describe("operators list metadata", () => {
  it.each([undefined, "1", "abc"])("keeps page=%s indexable", async (page) => {
    expect(await metadataFor(page)).toEqual({
      alternates: { canonical: "/operators" },
    });
  });

  it.each(["2", ["3", "1"]])("noindexes paginated page=%s", async (page) => {
    expect(await metadataFor(page)).toEqual({
      alternates: { canonical: "/operators" },
      robots: { index: false, follow: true },
    });
  });
});
