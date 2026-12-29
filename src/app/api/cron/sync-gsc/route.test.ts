import { NextRequest } from 'next/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { syncGscData } from '@/server/jobs/sync-gsc';
import { syncGscDailyTotals } from '@/server/jobs/sync-gsc-totals';
import { syncGscPageQueries } from '@/server/jobs/sync-gsc-pages';

vi.mock('@/lib/cron/authorize', () => ({
  isCronAuthorized: () => true,
  unauthorizedResponse: vi.fn(),
}));
vi.mock('@/server/jobs/sync-gsc', () => ({ syncGscData: vi.fn() }));
vi.mock('@/server/jobs/sync-gsc-totals', () => ({ syncGscDailyTotals: vi.fn() }));
vi.mock('@/server/jobs/sync-gsc-pages', () => ({ syncGscPageQueries: vi.fn() }));

const request = () => new NextRequest('http://localhost/api/cron/sync-gsc');

describe('sync-gsc cron route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(syncGscData).mockResolvedValue({ keywordsUpserted: 1, snapshotsCreated: 1 } as never);
    vi.mocked(syncGscPageQueries).mockResolvedValue({ pageQueriesStored: 0 });
  });

  it('syncs daily totals after the keywords', async () => {
    vi.mocked(syncGscDailyTotals).mockResolvedValue({ daysUpserted: 3 });

    const response = await GET(request());

    expect(syncGscDailyTotals).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, daysUpserted: 3 });
  });

  it('returns 500 when the totals sync fails', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.mocked(syncGscDailyTotals).mockRejectedValue(new Error('boom'));

    const response = await GET(request());

    expect(response.status).toBe(500);
  });

  it('syncs page queries after the daily totals', async () => {
    vi.mocked(syncGscDailyTotals).mockResolvedValue({ daysUpserted: 3 });
    vi.mocked(syncGscPageQueries).mockResolvedValue({ pageQueriesStored: 7 });

    const response = await GET(request());

    expect(vi.mocked(syncGscPageQueries).mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(syncGscDailyTotals).mock.invocationCallOrder[0]
    );
    expect(await response.json()).toMatchObject({ success: true, pageQueriesStored: 7 });
  });

  it('returns 500 when the page queries sync fails', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.mocked(syncGscDailyTotals).mockResolvedValue({ daysUpserted: 3 });
    vi.mocked(syncGscPageQueries).mockRejectedValue(new Error('boom'));

    const response = await GET(request());

    expect(response.status).toBe(500);
  });
});
