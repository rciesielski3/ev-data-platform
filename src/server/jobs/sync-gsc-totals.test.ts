import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncGscDailyTotals } from './sync-gsc-totals';
import { fetchGscDailyTotals } from '../../lib/gsc/client';
import { prisma } from '../../lib/db/prisma';

vi.mock('../../lib/gsc/client', () => ({ fetchGscDailyTotals: vi.fn() }));

vi.mock('../../lib/db/prisma', () => ({
  prisma: {
    gscDailyTotal: {
      findFirst: vi.fn(),
      createMany: vi.fn((args) => args),
      upsert: vi.fn((args) => args),
    },
    $transaction: vi.fn(),
  },
}));

const SITE = 'https://evsource.pl';
const NOW = new Date('2026-12-29T02:00:00.000Z');
const row = { date: '2026-12-26', clicks: 2, impressions: 90, ctr: 0.022, position: 31.5 };

const withHistory = (latest = '2026-12-27') =>
  vi.mocked(prisma.gscDailyTotal.findFirst).mockResolvedValue({ date: new Date(latest) } as never);

describe('syncGscDailyTotals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_GSC_SITE_URL = SITE;
    vi.mocked(fetchGscDailyTotals).mockResolvedValue([row]);
  });

  it('requests the last 10 days when history exists', async () => {
    withHistory();

    await syncGscDailyTotals(NOW);

    expect(fetchGscDailyTotals).toHaveBeenCalledWith(new Date('2026-12-19T02:00:00.000Z'), NOW);
    expect(prisma.gscDailyTotal.findFirst).toHaveBeenCalledWith({
      where: { siteUrl: SITE },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
  });

  it('catches up from the latest stored day after an outage', async () => {
    withHistory('2026-11-29');
    vi.mocked(fetchGscDailyTotals).mockResolvedValue([
      { ...row, date: '2026-11-29' },
      { ...row, date: '2026-11-30' },
      row,
    ]);

    const result = await syncGscDailyTotals(NOW);

    expect(fetchGscDailyTotals).toHaveBeenCalledWith(new Date('2026-11-29T00:00:00.000Z'), NOW);
    expect(prisma.gscDailyTotal.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.gscDailyTotal.createMany).toHaveBeenCalledWith({
      data: [
        { ...row, siteUrl: SITE, date: new Date('2026-11-30') },
        { ...row, siteUrl: SITE, date: new Date('2026-12-26') },
      ],
      skipDuplicates: true,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ daysUpserted: 3 });
  });

  it('never requests more than 480 days', async () => {
    withHistory('2024-01-01');

    await syncGscDailyTotals(NOW);

    expect(fetchGscDailyTotals).toHaveBeenCalledWith(
      new Date(NOW.getTime() - 480 * 24 * 60 * 60 * 1000),
      NOW
    );
  });

  it('writes nothing when the Google request fails', async () => {
    withHistory();
    vi.mocked(fetchGscDailyTotals).mockRejectedValue(new Error('GSC API error'));

    await expect(syncGscDailyTotals(NOW)).rejects.toThrow('GSC API error');

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.gscDailyTotal.createMany).not.toHaveBeenCalled();
    expect(prisma.gscDailyTotal.upsert).not.toHaveBeenCalled();
  });

  it('backfills 480 days when the table is empty', async () => {
    vi.mocked(prisma.gscDailyTotal.findFirst).mockResolvedValue(null);

    const result = await syncGscDailyTotals(NOW);

    expect(fetchGscDailyTotals).toHaveBeenCalledWith(
      new Date(NOW.getTime() - 480 * 24 * 60 * 60 * 1000),
      NOW
    );
    expect(prisma.gscDailyTotal.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.gscDailyTotal.createMany).toHaveBeenCalledWith({
      data: [{ ...row, siteUrl: SITE, date: new Date('2026-12-26T00:00:00.000Z') }],
      skipDuplicates: true,
    });
    expect(prisma.gscDailyTotal.upsert).not.toHaveBeenCalled();
    expect(result).toEqual({ daysUpserted: 1 });
  });

  it('upserts one row per day keyed on siteUrl and date', async () => {
    withHistory();
    vi.mocked(fetchGscDailyTotals).mockResolvedValue([row, { ...row, date: '2026-12-27' }]);

    vi.mocked(prisma.gscDailyTotal.findFirst).mockResolvedValue({
      date: new Date('2026-12-27'),
    } as never);

    const result = await syncGscDailyTotals(NOW);

    const date = new Date('2026-12-26T00:00:00.000Z');
    const metrics = { clicks: 2, impressions: 90, ctr: 0.022, position: 31.5 };
    expect(prisma.gscDailyTotal.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.gscDailyTotal.upsert).toHaveBeenNthCalledWith(1, {
      where: { siteUrl_date: { siteUrl: SITE, date } },
      update: metrics,
      create: { ...metrics, siteUrl: SITE, date },
      select: { id: true },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(
      vi.mocked(prisma.gscDailyTotal.upsert).mock.calls.map(([args]) => args)
    );
    expect(prisma.gscDailyTotal.createMany).not.toHaveBeenCalled();
    expect(result).toEqual({ daysUpserted: 2 });
  });

  it('writes nothing when Google returns no rows', async () => {
    withHistory();
    vi.mocked(fetchGscDailyTotals).mockResolvedValue([]);

    const result = await syncGscDailyTotals(NOW);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.gscDailyTotal.createMany).not.toHaveBeenCalled();
    expect(result).toEqual({ daysUpserted: 0 });
  });
});
