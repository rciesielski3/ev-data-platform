export type DailyRow = {
  date: string;
  clicks: number;
  impressions: number;
  position: number;
};

export const RANGES = [7, 28, 90, "all"] as const;

export type Range = (typeof RANGES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

const countDays = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;

const sumTotals = (rows: DailyRow[]) => {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const weighted = rows.reduce((sum, row) => sum + row.position * row.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : null,
    position: impressions > 0 ? weighted / impressions : null,
  };
};

const relative = (current: number, previous: number) =>
  previous > 0 ? (current - previous) / previous : null;

const difference = (current: number | null, previous: number | null) =>
  current === null || previous === null ? null : current - previous;

/** `rows` must be sorted by date, one row per day. */
export const summarizeRange = (rows: DailyRow[], range: Range) => {
  if (rows.length === 0) return null;

  const end = rows[rows.length - 1]!.date;
  const start = range === "all" ? rows[0]!.date : addDays(end, 1 - range);
  const current = rows.filter((row) => row.date >= start);
  const previous =
    range === "all"
      ? []
      : rows.filter((row) => row.date >= addDays(start, -range) && row.date < start);

  const totals = sumTotals(current);
  let change = null;
  if (range !== "all" && current.length === range && previous.length === range) {
    const before = sumTotals(previous);
    change = {
      previous: before,
      clicks: relative(totals.clicks, before.clicks),
      impressions: relative(totals.impressions, before.impressions),
      ctr: difference(totals.ctr, before.ctr),
      position: difference(totals.position, before.position),
    };
  }

  return { start, end, days: countDays(start, end), rows: current, totals, change };
};
