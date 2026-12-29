import { describe, it, expect } from 'vitest';
import { findCompetingPages, summarizePages } from './pages';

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
