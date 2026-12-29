import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";

import { DATA_REVALIDATE_SECONDS } from "@/lib/db/cache-ttl";
import { reviveDates } from "@/lib/db/cached-detail-queries";
import { prisma } from "@/lib/db/prisma";
import type { SnapshotDateRange } from "@/lib/snapshots/snapshot-date";

const DATE_KEYS = ["snapshotDate", "capturedAt"] as const;
const cacheOptions = { revalidate: DATA_REVALIDATE_SECONDS };

// operatorStats is ~350 KB per day; it stays on the single-date queries only.
const fetchSnapshotsInRange = unstable_cache(
  (from: string | null, to: string | null) =>
    prisma.dailySnapshot.findMany({
      where: {
        snapshotDate: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        },
      },
      orderBy: { snapshotDate: "asc" },
      omit: { precomputedStats: true, operatorStats: true },
    }),
  ["snapshot-summaries-in-range"],
  cacheOptions,
);

// Totals only: full rows carry per-operator JSON, too large for the cache over long ranges.
const fetchTrendSnapshots = unstable_cache(
  (from: string | null, to: string | null) =>
    prisma.dailySnapshot.findMany({
      where: {
        snapshotDate: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        },
      },
      orderBy: { snapshotDate: "asc" },
      select: {
        snapshotDate: true,
        totalStationCount: true,
        totalHpcStationCount: true,
        totalConnectorCount: true,
      },
    }),
  ["trend-snapshots"],
  cacheOptions,
);

const fetchSnapshotByDate = unstable_cache(
  (date: string) =>
    prisma.dailySnapshot.findUnique({
      where: { snapshotDate: new Date(date) },
      omit: { precomputedStats: true },
    }),
  ["snapshot-by-date"],
  cacheOptions,
);

const fetchLatestSnapshot = unstable_cache(
  () =>
    prisma.dailySnapshot.findFirst({
      orderBy: { snapshotDate: "desc" },
      omit: { precomputedStats: true },
    }),
  ["latest-snapshot"],
  cacheOptions,
);

const fetchLatestPrecomputedStats = unstable_cache(
  () =>
    prisma.dailySnapshot.findFirst({
      where: { precomputedStats: { not: Prisma.DbNull } },
      orderBy: { snapshotDate: "desc" },
      select: { precomputedStats: true },
    }),
  ["latest-precomputed-stats"],
  cacheOptions,
);

export const getSnapshotsInRange = async (range: SnapshotDateRange) => {
  const snapshots = await fetchSnapshotsInRange(
    range.from?.toISOString() ?? null,
    range.to?.toISOString() ?? null,
  );
  return snapshots.map((snapshot) => reviveDates(snapshot, DATE_KEYS));
};

export const getTrendSnapshots = async (range: SnapshotDateRange) => {
  const snapshots = await fetchTrendSnapshots(
    range.from?.toISOString() ?? null,
    range.to?.toISOString() ?? null,
  );
  return snapshots.map((snapshot) => ({
    ...reviveDates(snapshot, ["snapshotDate"]),
  }));
};

export const getSnapshotByDate = async (date: Date) => {
  const snapshot = await fetchSnapshotByDate(date.toISOString());
  return snapshot ? reviveDates(snapshot, DATE_KEYS) : null;
};

export const getLatestSnapshot = async () => {
  const snapshot = await fetchLatestSnapshot();
  return snapshot ? reviveDates(snapshot, DATE_KEYS) : null;
};

export const getLatestPrecomputedStats = () => fetchLatestPrecomputedStats();
