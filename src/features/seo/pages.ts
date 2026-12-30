import { REGIONAL_CITIES } from '@/lib/config/regional-cities';
import type { GscPageQueryRow } from '@/lib/gsc/types';

const COMPETING_MIN_IMPRESSIONS = 10;
export const NEAR_PAGE_ONE = { minPosition: 8, maxPosition: 20, minImpressions: 10 };
export const LOW_CTR = { maxPosition: 8, minImpressions: 50, maxCtr: 0.01 };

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

export const findNearPageOne = (rows: GscPageQueryRow[]) =>
  mergeFragments(rows)
    .filter(
      ({ position, impressions }) =>
        position >= NEAR_PAGE_ONE.minPosition &&
        position <= NEAR_PAGE_ONE.maxPosition &&
        impressions >= NEAR_PAGE_ONE.minImpressions
    )
    .sort(byImpressions);

export const findLowCtrPages = (rows: GscPageQueryRow[]) =>
  summarizePages(rows).filter(
    ({ position, impressions, clicks }) =>
      position < LOW_CTR.maxPosition &&
      impressions >= LOW_CTR.minImpressions &&
      clicks / impressions < LOW_CTR.maxCtr
  );

const HUB_SECTIONS = new Set([
  'stations',
  'operators',
  'provinces',
  'connectors',
  'coverage',
  'corridors',
  'insights',
  'trends',
  'state-of-charging',
  'reports',
]);

const citySlugs = new Set(REGIONAL_CITIES.map(({ slug }) => slug));

export type PageType =
  | 'home'
  | 'map'
  | 'station'
  | 'regional'
  | 'hubs'
  | 'vehicles'
  | 'blog'
  | 'other';

const classifyPage = (url: string): PageType => {
  const [section, child] = new URL(url, 'https://evsource.pl').pathname.split('/').filter(Boolean);
  if (!section) return 'home';
  if (section === 'map' || section === 'vehicles' || section === 'blog') return section;
  if (section === 'stations' && child) return citySlugs.has(child) ? 'regional' : 'station';
  return HUB_SECTIONS.has(section) ? 'hubs' : 'other';
};

export const summarizePageTypes = (rows: GscPageQueryRow[]) => {
  const groups = new Map<PageType, ReturnType<typeof summarizePages>>();
  for (const page of summarizePages(rows)) {
    const type = classifyPage(page.page);
    groups.set(type, [...(groups.get(type) ?? []), page]);
  }

  return [...groups]
    .map(([type, pages]) => {
      const impressions = pages.reduce((sum, page) => sum + page.impressions, 0);
      return {
        type,
        pages: pages.length,
        clicks: pages.reduce((sum, page) => sum + page.clicks, 0),
        impressions,
        position:
          pages.reduce((sum, page) => sum + page.position * page.impressions, 0) / impressions,
      };
    })
    .sort(byImpressions);
};
