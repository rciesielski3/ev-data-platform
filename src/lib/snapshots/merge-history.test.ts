import { describe, expect, it } from "vitest";

import { mergeSnapshotHistory } from "@/lib/snapshots/merge-history";

describe("mergeSnapshotHistory", () => {
  it("keeps committed dates missing from the database and prefers current values", () => {
    const merged = mergeSnapshotHistory(
      [{ date: "2026-06-18", total: 1 }, { date: "2026-06-21", total: 2 }],
      [{ date: "2026-06-22", total: 4 }, { date: "2026-06-21", total: 3 }],
    );

    expect(merged).toEqual([
      { date: "2026-06-18", total: 1 },
      { date: "2026-06-21", total: 3 },
      { date: "2026-06-22", total: 4 },
    ]);
  });
});
