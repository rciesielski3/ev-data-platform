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

export const summarizePages = (rows: GscPageQueryRow[]) =>
  groupBy(rows, 'page')
    .map(([page, group]) => {
      const impressions = sumImpressions(group);
      return {
        page,
        clicks: group.reduce((sum, { clicks }) => sum + clicks, 0),
        impressions,
        position:
          group.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions,
        topQuery: [...group].sort(byImpressions)[0].query,
      };
    })
    .sort(byImpressions);

export const findCompetingPages = (rows: GscPageQueryRow[]) =>
  groupBy(
    rows.filter(({ impressions }) => impressions >= COMPETING_MIN_IMPRESSIONS),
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
