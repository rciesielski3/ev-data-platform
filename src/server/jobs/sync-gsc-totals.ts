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
  const hasHistory = await prisma.gscDailyTotal.findFirst({
    where: { siteUrl },
    select: { id: true },
  });
  const days = hasHistory ? REFRESH_DAYS : BACKFILL_DAYS;
  const rows = await fetchGscDailyTotals(new Date(now.getTime() - days * DAY_MS), now);
  if (rows.length === 0) {
    return { daysUpserted: 0 };
  }

  const totals = rows.map(({ date, ...metrics }) => ({ siteUrl, date: new Date(date), ...metrics }));

  if (!hasHistory) {
    await prisma.gscDailyTotal.createMany({ data: totals, skipDuplicates: true });
  } else {
    await prisma.$transaction(
      totals.map(({ siteUrl, date, ...metrics }) =>
        prisma.gscDailyTotal.upsert({
          where: { siteUrl_date: { siteUrl, date } },
          update: metrics,
          create: { siteUrl, date, ...metrics },
          select: { id: true },
        })
      )
    );
  }

  return { daysUpserted: totals.length };
};
