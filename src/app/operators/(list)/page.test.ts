import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "./page";

vi.mock("@/lib/db/cached-queries", () => ({
  getOperatorIntelligenceRows: vi.fn(),
  getOperatorPages: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(),
  getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

const metadataFor = (page?: string | string[]) =>
  generateMetadata({ searchParams: Promise.resolve({ page }) });

describe("operators list metadata", () => {
  it("has its own title, description and social tags", async () => {
    const metadata = await metadataFor();

    expect(metadata.title).toBe("operators.metaTitle");
    expect(metadata.description).toBe("operators.metaDescription");
    expect(metadata.openGraph).toMatchObject({
      url: "/operators",
      title: "operators.metaTitle",
      description: "operators.metaDescription",
    });
  });

  it.each([undefined, "1", "abc"])("keeps page=%s indexable", async (page) => {
    const metadata = await metadataFor(page);

    expect(metadata.alternates).toEqual({ canonical: "/operators" });
    expect(metadata.robots).toBeUndefined();
  });

  it.each(["2", ["3", "1"]])("noindexes paginated page=%s", async (page) => {
    const metadata = await metadataFor(page);

    expect(metadata.alternates).toEqual({ canonical: "/operators" });
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
