import { describe, expect, it } from "vitest";

import { findLosingRank, rankLatestKeywords, type KeywordSnapshot } from "./keywords";

const LATEST = new Date("2026-12-29T00:00:00Z");
const WEEK_BEFORE = new Date("2026-12-22T00:00:00Z");

const snapshot = (query: string, overrides: Partial<KeywordSnapshot> = {}): KeywordSnapshot => ({
  query,
  date: LATEST,
  position: 10,
  clicks: 0,
  impressions: 20,
  ctr: 0,
  ...overrides,
});

describe("rankLatestKeywords", () => {
  it("keeps only the latest sync, sorted by clicks then impressions", () => {
    const ranked = rankLatestKeywords(
      [
        snapshot("few", { impressions: 5 }),
        snapshot("stale", { date: WEEK_BEFORE, clicks: 50 }),
        snapshot("many", { impressions: 90 }),
        snapshot("clicked", { clicks: 2, impressions: 3 }),
      ],
      LATEST,
    );

    expect(ranked.map(({ query }) => query)).toEqual(["clicked", "many", "few"]);
  });
});

describe("findLosingRank", () => {
  it("compares the latest sync with the one a week earlier, biggest drop first", () => {
    const losing = findLosingRank(
      [
        snapshot("small", { date: WEEK_BEFORE, position: 4 }),
        snapshot("small", { position: 10 }),
        snapshot("big", { date: WEEK_BEFORE, position: 5 }),
        snapshot("big", { position: 25 }),
        snapshot("steady", { date: WEEK_BEFORE, position: 9 }),
        snapshot("steady", { position: 11 }),
      ],
      LATEST,
    );

    expect(losing.map(({ query, previousPosition, drop }) => [query, previousPosition, drop])).toEqual([
      ["big", 5, 20],
      ["small", 4, 6],
    ]);
  });

  it("skips keywords that are stale, new or seen too rarely", () => {
    const losing = findLosingRank(
      [
        snapshot("gone", { date: WEEK_BEFORE, position: 2 }),
        snapshot("new", { position: 40 }),
        snapshot("rare", { date: WEEK_BEFORE, position: 2 }),
        snapshot("rare", { position: 40, impressions: 1 }),
      ],
      LATEST,
    );

    expect(losing).toEqual([]);
  });
});
