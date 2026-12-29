import { buildPriceSummary } from "@/features/pricing/price-summary";
import { prisma } from "@/lib/db/prisma";
import { formatUtcDateKey, toUtcMidnight } from "@/lib/snapshots/snapshot-date";
import {
  fetchEipaDynamic,
  fetchEipaPoints,
  fetchEipaPools,
  fetchEipaStations,
} from "@/lib/sources/eipa/fetch";

const MIN_PRICED_POINTS = 5000;

export const capturePriceSummary = async (now: Date = new Date()) => {
  const [dynamic, points, stations, pools] = await Promise.all([
    fetchEipaDynamic(),
    fetchEipaPoints(),
    fetchEipaStations(),
    fetchEipaPools(),
  ]);
  const summary = buildPriceSummary({
    dynamic: dynamic.data,
    points: points.data,
    stations: stations.data,
    pools: pools.data,
    now,
  });
  const day = toUtcMidnight(now);
  const date = formatUtcDateKey(day);

  // An empty pool export leaves the overall figures intact, so operators are checked too.
  if (
    !summary.overall ||
    summary.overall.points < MIN_PRICED_POINTS ||
    Object.keys(summary.byOperator).length === 0
  ) {
    return { date, status: "skipped" as const };
  }

  await prisma.dailyPriceSummary.upsert({
    where: { date: day },
    update: { summary, capturedAt: now },
    create: { date: day, summary, capturedAt: now },
    select: { id: true },
  });

  return { date, status: "captured" as const };
};
