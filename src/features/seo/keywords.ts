export type KeywordSnapshot = {
  query: string;
  date: Date;
  position: number;
  clicks: number;
  impressions: number;
  ctr: number;
};

export const RANK_DROP_THRESHOLD = 5;
export const RANK_MIN_IMPRESSIONS = 5;
const COMPARISON_DAYS = 7;

export const comparisonDate = (latest: Date) =>
  new Date(latest.getTime() - COMPARISON_DAYS * 24 * 60 * 60 * 1000);

const onDay = (snapshots: KeywordSnapshot[], day: Date) =>
  snapshots.filter(({ date }) => date.getTime() === day.getTime());

export const rankLatestKeywords = (snapshots: KeywordSnapshot[], latest: Date) =>
  onDay(snapshots, latest).sort(
    (a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.query.localeCompare(b.query),
  );

export const findLosingRank = (snapshots: KeywordSnapshot[], latest: Date) => {
  const before = new Map(
    onDay(snapshots, comparisonDate(latest)).map((snapshot) => [snapshot.query, snapshot]),
  );

  return onDay(snapshots, latest)
    .flatMap((current) => {
      const previous = before.get(current.query);
      if (!previous) return [];
      if (Math.min(current.impressions, previous.impressions) < RANK_MIN_IMPRESSIONS) return [];
      const drop = current.position - previous.position;
      return drop > RANK_DROP_THRESHOLD
        ? [{ ...current, previousPosition: previous.position, drop }]
        : [];
    })
    .sort((a, b) => b.drop - a.drop);
};
