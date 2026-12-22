import { describe, expect, it } from "vitest";

import { mayExistAfterSnapshot } from "@/lib/fallback/snapshot-miss";

const cuidAt = (iso: string) => `c${Date.parse(iso).toString(36).padStart(8, "0")}abcdefghijklmnop`;

describe("mayExistAfterSnapshot", () => {
  const generatedAt = "2026-12-07T05:00:00.000Z";

  it("rejects ids created long before the snapshot", () => {
    expect(mayExistAfterSnapshot(cuidAt("2026-11-01T00:00:00.000Z"), generatedAt)).toBe(false);
  });

  it("accepts ids created after the snapshot, and within the clock margin before it", () => {
    expect(mayExistAfterSnapshot(cuidAt("2026-12-07T06:00:00.000Z"), generatedAt)).toBe(true);
    expect(mayExistAfterSnapshot(cuidAt("2026-12-07T04:30:00.000Z"), generatedAt)).toBe(true);
  });

  it("rejects ids that are not cuid-shaped", () => {
    expect(mayExistAfterSnapshot("910", generatedAt)).toBe(false);
    expect(mayExistAfterSnapshot("not-in-snapshot", generatedAt)).toBe(false);
    expect(mayExistAfterSnapshot("C" + cuidAt("2026-12-08T00:00:00.000Z").slice(1), generatedAt)).toBe(false);
  });

  it("rejects ids whose embedded timestamp is more than a few minutes in the future", () => {
    const now = Date.parse("2026-12-15T00:00:00.000Z");
    expect(mayExistAfterSnapshot(cuidAt("2026-12-15T00:03:00.000Z"), generatedAt, now)).toBe(true);
    expect(mayExistAfterSnapshot(cuidAt("2026-12-15T00:30:00.000Z"), generatedAt, now)).toBe(false);
    expect(mayExistAfterSnapshot(cuidAt("2026-12-16T00:00:00.000Z"), generatedAt, now)).toBe(false);
    expect(mayExistAfterSnapshot("czzzzzzzzzzzzzzzzzzzzzzzz", generatedAt, now)).toBe(false);
  });
});
