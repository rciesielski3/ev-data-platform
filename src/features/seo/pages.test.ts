import { describe, it, expect } from 'vitest';
import {
  findCompetingPages,
  findLowCtrPages,
  findNearPageOne,
  summarizePages,
  summarizePageTypes,
} from './pages';

const row = (page: string, query: string, impressions: number, position = 1, clicks = 0) => ({
  page,
  query,
  clicks,
  impressions,
  position,
});

describe('summarizePages', () => {
  it('weights position by impressions', () => {
    const [summary] = summarizePages([row('/a', 'x', 90, 10, 2), row('/a', 'y', 10, 30, 1)]);

    expect(summary).toEqual({
      page: '/a',
      clicks: 3,
      impressions: 100,
      position: 12,
      topQuery: 'x',
    });
  });

  it('takes the query with the most impressions and sorts pages by impressions', () => {
    const summaries = summarizePages([
      row('/a', 'x', 5),
      row('/b', 'small', 10),
      row('/b', 'big', 40),
    ]);

    expect(summaries.map(({ page, topQuery }) => [page, topQuery])).toEqual([
      ['/b', 'big'],
      ['/a', 'x'],
    ]);
  });

  it('returns nothing for no rows', () => {
    expect(summarizePages([])).toEqual([]);
  });
});

describe('findCompetingPages', () => {
  it('lists only queries with two or more pages over 10 impressions', () => {
    const competing = findCompetingPages([
      row('/a', 'shared', 10),
      row('/b', 'shared', 20),
      row('/c', 'shared', 9),
      row('/a', 'one strong page', 50),
      row('/b', 'one strong page', 9),
      row('/a', 'single', 100),
    ]);

    expect(competing).toEqual([{ query: 'shared', pages: ['/b', '/a'] }]);
  });

  it('orders queries by the impressions of their competing pages', () => {
    const competing = findCompetingPages([
      row('/a', 'small', 10),
      row('/b', 'small', 10),
      row('/a', 'big', 100),
      row('/b', 'big', 100),
    ]);

    expect(competing.map(({ query }) => query)).toEqual(['big', 'small']);
  });
});

describe('URL fragments', () => {
  const rows = [
    row('/stations', 'x', 6, 10, 1),
    row('/stations#faq', 'x', 4, 20, 2),
    row('/map?province=a', 'x', 10),
    row('/map', 'x', 9),
  ];

  it('merges rows that differ only by fragment in page summaries', () => {
    expect(summarizePages(rows)[0]).toEqual({
      page: '/stations',
      clicks: 3,
      impressions: 10,
      position: 14,
      topQuery: 'x',
    });
    expect(summarizePages(rows).map(({ page }) => page)).toEqual([
      '/stations',
      '/map?province=a',
      '/map',
    ]);
  });

  it('applies the competing threshold after merging fragments', () => {
    expect(findCompetingPages(rows)).toEqual([
      { query: 'x', pages: ['/stations', '/map?province=a'] },
    ]);
  });

  it('does not report a page as competing with its own fragment', () => {
    expect(
      findCompetingPages([row('/stations', 'x', 50), row('/stations#faq', 'x', 50)])
    ).toEqual([]);
  });
});

describe('findNearPageOne', () => {
  it('keeps page and query pairs at position 8 to 20 with enough impressions', () => {
    const found = findNearPageOne([
      row('/a', 'near', 50, 12),
      row('/a', 'edge-low', 10, 8),
      row('/a', 'edge-high', 30, 20),
      row('/a', 'page-one', 90, 7.9),
      row('/a', 'far', 90, 20.1),
      row('/a', 'rare', 9, 12),
    ]);

    expect(found.map(({ query }) => query)).toEqual(['near', 'edge-high', 'edge-low']);
  });
});

describe('findLowCtrPages', () => {
  it('lists well ranked pages with many impressions and a CTR under 1%', () => {
    const found = findLowCtrPages([
      row('/ignored', 'x', 200, 3, 0),
      row('/ignored', 'y', 100, 3, 1),
      row('/clicked', 'x', 100, 3, 5),
      row('/low', 'x', 500, 15, 0),
      row('/rare', 'x', 49, 2, 0),
    ]);

    expect(found.map(({ page }) => page)).toEqual(['/ignored']);
  });
});

describe('summarizePageTypes', () => {
  it('totals clicks, impressions and position by kind of page', () => {
    const types = summarizePageTypes([
      row('https://evsource.pl/', 'a', 1),
      row('https://evsource.pl/map?province=a', 'a', 2),
      row('https://evsource.pl/stations/cm123', 'a', 30, 10, 1),
      row('https://evsource.pl/stations/cm456#top', 'a', 10, 30),
      row('https://evsource.pl/stations/warszawa', 'a', 3),
      row('https://evsource.pl/stations', 'a', 4),
      row('https://evsource.pl/operators/greenway', 'a', 5),
      row('https://evsource.pl/vehicles/abc', 'a', 6),
      row('https://evsource.pl/blog/post', 'a', 7),
      row('https://evsource.pl/privacy', 'a', 8),
    ]);

    expect(types[0]).toEqual({ type: 'station', pages: 2, clicks: 1, impressions: 40, position: 15 });
    expect(Object.fromEntries(types.map(({ type, impressions }) => [type, impressions]))).toEqual({
      home: 1,
      map: 2,
      station: 40,
      regional: 3,
      hubs: 9,
      vehicles: 6,
      blog: 7,
      other: 8,
    });
  });
});
