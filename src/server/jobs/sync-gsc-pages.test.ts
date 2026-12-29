import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncGscPageQueries } from './sync-gsc-pages';
import { fetchGscPageQueries } from '../../lib/gsc/client';
import { prisma } from '../../lib/db/prisma';

vi.mock('../../lib/gsc/client', () => ({ fetchGscPageQueries: vi.fn() }));

vi.mock('../../lib/db/prisma', () => ({
  prisma: {
    gscPageQuery: {
      deleteMany: vi.fn(() => 'delete'),
      createMany: vi.fn(() => 'create'),
    },
    $transaction: vi.fn(),
  },
}));

const SITE = 'https://evsource.pl';
const NOW = new Date('2026-12-29T02:00:00.000Z');
const row = {
  page: 'https://evsource.pl/map',
  query: 'mapa ładowarek',
  clicks: 2,
  impressions: 90,
  position: 31.5,
};

describe('syncGscPageQueries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_GSC_SITE_URL = SITE;
    vi.mocked(fetchGscPageQueries).mockResolvedValue([row]);
  });

  it('requests the last 28 days, both ends included', async () => {
    await syncGscPageQueries(NOW);

    expect(fetchGscPageQueries).toHaveBeenCalledWith(new Date('2026-12-02T02:00:00.000Z'), NOW);
  });

  it('replaces the previous window', async () => {
    const result = await syncGscPageQueries(NOW);

    expect(prisma.gscPageQuery.deleteMany).toHaveBeenCalledWith({ where: { siteUrl: SITE } });
    expect(prisma.gscPageQuery.createMany).toHaveBeenCalledWith({
      data: [{ ...row, siteUrl: SITE }],
      skipDuplicates: true,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(['delete', 'create']);
    expect(result).toEqual({ pageQueriesStored: 1 });
  });

  it('keeps the previous window when Google returns no rows', async () => {
    vi.mocked(fetchGscPageQueries).mockResolvedValue([]);

    const result = await syncGscPageQueries(NOW);

    expect(prisma.gscPageQuery.deleteMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(result).toEqual({ pageQueriesStored: 0 });
  });

  it('keeps the previous window when the Google request fails', async () => {
    vi.mocked(fetchGscPageQueries).mockRejectedValue(new Error('GSC API error'));

    await expect(syncGscPageQueries(NOW)).rejects.toThrow('GSC API error');

    expect(prisma.gscPageQuery.deleteMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
