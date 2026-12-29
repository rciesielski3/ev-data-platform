import {
  buildPriceSummary,
  type PriceSummary,
} from "@/features/pricing/price-summary";
import { prisma } from "@/lib/db/prisma";
import { formatUtcDateKey, toUtcMidnight } from "@/lib/snapshots/snapshot-date";
import {
  fetchEipaDynamic,
  fetchEipaPoints,
  fetchEipaPools,
  fetchEipaStations,
} from "@/lib/sources/eipa/fetch";
import type {
  EipaDynamicPoint,
  EipaPoint,
  EipaPool,
  EipaStation,
} from "@/lib/sources/eipa/types";

// Record minimums are about 80% of the live export on 2026-12-29:
// dynamic 15169, points 15169, stations 7488, pools 6060, priced 13398.
const LIMITS = {
  minRecords: { dynamic: 12000, points: 12000, stations: 6000, pools: 4800 },
  maxDynamicPointGap: 0.1,
  minResolvedShare: 0.95,
  minPricedPoints: 8000,
  maxExportAgeMs: 48 * 60 * 60 * 1000,
};

type ExportName = keyof typeof LIMITS.minRecords;

type Exports = {
  dynamic: EipaDynamicPoint[];
  points: EipaPoint[];
  stations: EipaStation[];
  pools: EipaPool[];
};

const exportNames = Object.keys(LIMITS.minRecords) as ExportName[];

const countResolved = ({ dynamic, points, stations, pools }: Exports) => {
  const stationByPoint = new Map(
    points.map((point) => [point.id, point.station_id]),
  );
  const poolByStation = new Map(
    stations.map((station) => [station.id, station.pool_id]),
  );
  const poolIds = new Set(pools.map((pool) => pool.id));
  const priced = dynamic.filter(({ prices }) =>
    prices?.some(({ unit }) => unit === "kWh"),
  );
  const resolved = priced.filter(({ point_id }) => {
    const stationId = stationByPoint.get(point_id);
    const poolId =
      stationId === undefined ? undefined : poolByStation.get(stationId);

    return poolId !== undefined && poolIds.has(poolId);
  });

  return { priced: priced.length, resolved: resolved.length };
};

const findExportProblem = (
  data: Exports,
  generated: Record<ExportName, string>,
  { priced, resolved }: ReturnType<typeof countResolved>,
  now: Date,
) => {
  for (const name of exportNames) {
    // A missing or unreadable timestamp yields NaN, which must count as stale.
    const age = now.getTime() - Date.parse(generated[name]);

    if (!(age <= LIMITS.maxExportAgeMs)) return `stale ${name} export`;
    if (data[name].length < LIMITS.minRecords[name]) return `too few ${name}`;
  }

  const gap = Math.abs(data.dynamic.length - data.points.length);

  if (gap > data.points.length * LIMITS.maxDynamicPointGap) {
    return "dynamic and points counts differ";
  }

  return resolved < priced * LIMITS.minResolvedShare
    ? "too many unresolved priced points"
    : null;
};

const findSummaryProblem = ({
  overall,
  byProvince,
  byOperator,
}: PriceSummary) => {
  if (!overall || overall.points < LIMITS.minPricedPoints) {
    return "too few priced points";
  }
  if (Object.keys(byProvince).length === 0) return "no province figures";

  return Object.keys(byOperator).length === 0 ? "no operator figures" : null;
};

export const capturePriceSummary = async (now: Date = new Date()) => {
  const [dynamic, points, stations, pools] = await Promise.all([
    fetchEipaDynamic(),
    fetchEipaPoints(),
    fetchEipaStations(),
    fetchEipaPools(),
  ]);
  const data = {
    dynamic: dynamic.data,
    points: points.data,
    stations: stations.data,
    pools: pools.data,
  };
  const generated = {
    dynamic: dynamic.generated,
    points: points.generated,
    stations: stations.generated,
    pools: pools.generated,
  };
  const day = toUtcMidnight(now);
  const date = formatUtcDateKey(day);
  const resolution = countResolved(data);
  const summary = buildPriceSummary({ ...data, now });
  const counts = {
    ...(Object.fromEntries(
      exportNames.map((name) => [name, data[name].length]),
    ) as Record<ExportName, number>),
    ...resolution,
    summarized: summary.overall?.points ?? 0,
  };
  const reason =
    findExportProblem(data, generated, resolution, now) ??
    findSummaryProblem(summary);

  if (reason) {
    return { date, status: "skipped" as const, reason, counts };
  }

  // Stored history cannot be recomputed, so the recent-prices variant is kept too.
  const stored = {
    ...summary,
    last90Days: buildPriceSummary({ ...data, now, maxAgeDays: 90 }),
  };

  await prisma.dailyPriceSummary.upsert({
    where: { date: day },
    update: { summary: stored, capturedAt: now },
    create: { date: day, summary: stored, capturedAt: now },
    select: { id: true },
  });

  return { date, status: "captured" as const, counts };
};
