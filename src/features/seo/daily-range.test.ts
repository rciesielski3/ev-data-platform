import { describe, expect, it } from "vitest";

import { summarizeRange, type DailyRow } from "./daily-range";

const day = (offset: number) =>
  new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);

const rows = (count: number, values: (index: number) => Partial<DailyRow> = () => ({})) =>
  Array.from({ length: count }, (_, index) => ({
    date: day(index),
    clicks: 1,
    impressions: 100,
    position: 10,
    ...values(index),
  }));

describe("summarizeRange", () => {
  it("returns null without data", () => {
    expect(summarizeRange([], 7)).toBeNull();
  });

  it("counts calendar days back from the latest date in the data", () => {
    const summary = summarizeRange(rows(20), 7)!;

    expect(summary.start).toBe(day(13));
    expect(summary.end).toBe(day(19));
    expect(summary.rows).toHaveLength(7);
    expect(summary.totals).toMatchObject({ clicks: 7, impressions: 700, ctr: 0.01, position: 10 });
  });

  it("weights the position by impressions", () => {
    const data = [
      { date: day(0), clicks: 0, impressions: 300, position: 10 },
      { date: day(1), clicks: 0, impressions: 100, position: 30 },
    ];

    expect(summarizeRange(data, "all")!.totals.position).toBe(15);
  });

  it("has no CTR or position without impressions", () => {
    const data = [{ date: day(0), clicks: 0, impressions: 0, position: 0 }];

    expect(summarizeRange(data, "all")!.totals).toMatchObject({ ctr: null, position: null });
  });

  it("compares with the previous equal period", () => {
    const data = rows(14, (index) =>
      index < 7 ? { clicks: 2, impressions: 100, position: 12 } : { clicks: 3, impressions: 200, position: 9 },
    );

    const { change } = summarizeRange(data, 7)!;

    expect(change!.clicks).toBeCloseTo(0.5);
    expect(change!.impressions).toBeCloseTo(1);
    expect(change!.ctr).toBeCloseTo(0.015 - 0.02);
    expect(change!.position).toBeCloseTo(-3);
  });

  it("has no change when the previous period misses a day", () => {
    const data = rows(14).filter(({ date }) => date !== day(3));

    expect(summarizeRange(data, 7)!.change).toBeNull();
  });

  it("has no change when the current period misses a day", () => {
    const data = rows(14).filter(({ date }) => date !== day(10));
    const summary = summarizeRange(data, 7)!;

    expect(summary.change).toBeNull();
    expect(summary.rows).toHaveLength(6);
    expect(summary.days).toBe(7);
  });

  it("keeps the previous totals, so a zero baseline can be shown", () => {
    const data = rows(14, (index) => (index < 7 ? { clicks: 0 } : {}));

    const { change } = summarizeRange(data, 7)!;

    expect(change!.clicks).toBeNull();
    expect(change!.previous).toMatchObject({ clicks: 0, impressions: 700 });
  });

  it("covers the whole history without a change for all", () => {
    const summary = summarizeRange(rows(200), "all")!;

    expect(summary.start).toBe(day(0));
    expect(summary.days).toBe(200);
    expect(summary.change).toBeNull();
  });
});
