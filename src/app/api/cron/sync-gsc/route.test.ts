import { NextRequest } from 'next/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { syncGscData } from '@/server/jobs/sync-gsc';
import { syncGscDailyTotals } from '@/server/jobs/sync-gsc-totals';

vi.mock('@/lib/cron/authorize', () => ({
  isCronAuthorized: () => true,
  unauthorizedResponse: vi.fn(),
}));
vi.mock('@/server/jobs/sync-gsc', () => ({ syncGscData: vi.fn() }));
vi.mock('@/server/jobs/sync-gsc-totals', () => ({ syncGscDailyTotals: vi.fn() }));

const request = () => new NextRequest('http://localhost/api/cron/sync-gsc');

describe('sync-gsc cron route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(syncGscData).mockResolvedValue({ keywordsUpserted: 1, snapshotsCreated: 1 } as never);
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
});
