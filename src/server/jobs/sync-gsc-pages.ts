import { prisma } from '@/lib/db/prisma';
import { fetchGscPageQueries } from '@/lib/gsc/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 28;

export const syncGscPageQueries = async (now: Date = new Date()) => {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) {
    throw new Error('GOOGLE_GSC_SITE_URL not set');
  }

  const rows = await fetchGscPageQueries(new Date(now.getTime() - (WINDOW_DAYS - 1) * DAY_MS), now);
  if (rows.length === 0) {
    return { pageQueriesStored: 0 };
  }

  await prisma.$transaction([
    prisma.gscPageQuery.deleteMany({ where: { siteUrl } }),
    prisma.gscPageQuery.createMany({
      data: rows.map((row) => ({ ...row, siteUrl })),
      skipDuplicates: true,
    }),
  ]);

  return { pageQueriesStored: rows.length };
};
