import type { GscPageQueryRow } from '@/lib/gsc/types';

const COMPETING_MIN_IMPRESSIONS = 10;

const sumImpressions = (rows: GscPageQueryRow[]) =>
  rows.reduce((sum, { impressions }) => sum + impressions, 0);

const groupBy = (rows: GscPageQueryRow[], key: 'page' | 'query') => {
  const groups = new Map<string, GscPageQueryRow[]>();
  for (const row of rows) {
    const group = groups.get(row[key]);
    if (group) group.push(row);
    else groups.set(row[key], [row]);
  }
  return [...groups];
};

const byImpressions = (a: { impressions: number }, b: { impressions: number }) =>
  b.impressions - a.impressions;

const sumClicks = (rows: GscPageQueryRow[]) => rows.reduce((sum, { clicks }) => sum + clicks, 0);

const weightedPosition = (rows: GscPageQueryRow[]) =>
  rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / sumImpressions(rows);

// Search Console reports in-page anchors as separate pages.
const mergeFragments = (rows: GscPageQueryRow[]): GscPageQueryRow[] => {
  const withoutFragment = rows.map((row) => ({ ...row, page: row.page.split('#')[0] }));
  return groupBy(withoutFragment, 'page').flatMap(([page, pageRows]) =>
    groupBy(pageRows, 'query').map(([query, group]) => ({
      page,
      query,
      clicks: sumClicks(group),
      impressions: sumImpressions(group),
      position: weightedPosition(group),
    }))
  );
};

export const summarizePages = (rows: GscPageQueryRow[]) =>
  groupBy(mergeFragments(rows), 'page')
    .map(([page, group]) => ({
      page,
      clicks: sumClicks(group),
      impressions: sumImpressions(group),
      position: weightedPosition(group),
      topQuery: [...group].sort(byImpressions)[0].query,
    }))
    .sort(byImpressions);

export const findCompetingPages = (rows: GscPageQueryRow[]) =>
  groupBy(
    mergeFragments(rows).filter(({ impressions }) => impressions >= COMPETING_MIN_IMPRESSIONS),
    'query'
  )
    .filter(([, group]) => group.length > 1)
    .map(([query, group]) => ({
      query,
      pages: [...group].sort(byImpressions).map(({ page }) => page),
      impressions: sumImpressions(group),
    }))
    .sort(byImpressions)
    .map(({ query, pages }) => ({ query, pages }));
