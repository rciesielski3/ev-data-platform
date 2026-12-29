import { prisma } from '@/lib/db/prisma';
import { fetchGscDailyTotals } from '@/lib/gsc/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const REFRESH_DAYS = 10;
const BACKFILL_DAYS = 480;

export const syncGscDailyTotals = async (now: Date = new Date()) => {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) {
    throw new Error('GOOGLE_GSC_SITE_URL not set');
  }

  // Read before the Google call: it decides which window to request.
  const latest = await prisma.gscDailyTotal.findFirst({
    where: { siteUrl },
    orderBy: { date: 'desc' },
    select: { date: true },
  });
  const daysAgo = (days: number) => now.getTime() - days * DAY_MS;
  const startTime = latest
    ? Math.max(Math.min(latest.date.getTime(), daysAgo(REFRESH_DAYS)), daysAgo(BACKFILL_DAYS))
    : daysAgo(BACKFILL_DAYS);
  const rows = await fetchGscDailyTotals(new Date(startTime), now);
  if (rows.length === 0) {
    return { daysUpserted: 0 };
  }

  const totals = rows.map(({ date, ...metrics }) => ({ siteUrl, date: new Date(date), ...metrics }));

  if (!latest) {
    await prisma.gscDailyTotal.createMany({ data: totals, skipDuplicates: true });
  } else {
    // Only already stored days need an upsert each; a long catch-up is one insert.
    const added = totals.filter(({ date }) => date > latest.date);
    const stored = totals.filter(({ date }) => date <= latest.date);
    await prisma.$transaction([
      ...stored.map(({ siteUrl, date, ...metrics }) =>
        prisma.gscDailyTotal.upsert({
          where: { siteUrl_date: { siteUrl, date } },
          update: metrics,
          create: { siteUrl, date, ...metrics },
          select: { id: true },
        })
      ),
      ...(added.length > 0
        ? [prisma.gscDailyTotal.createMany({ data: added, skipDuplicates: true })]
        : []),
    ]);
  }

  return { daysUpserted: totals.length };
};
