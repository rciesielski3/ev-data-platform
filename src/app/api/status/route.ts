import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

import { throwIfBudgetPaused } from "@/lib/budget/budget-level";
import { DatabaseBudgetPausedError } from "@/lib/budget/database-budget-paused-error";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const getStatusData = unstable_cache(
  async () => {
    const [evCount, stationCount, latestRuns] = await Promise.all([
      prisma.evModel.count(),
      prisma.chargingStation.count(),
      prisma.ingestionRun.findMany({
        orderBy: { startedAt: "desc" },
        take: 5,
        include: { source: true },
      }),
    ]);

    return { evCount, stationCount, latestRuns };
  },
  ["api-status"],
  { revalidate: 3600 },
);

const buildStatusResponse = async () => {
  const { evCount, stationCount, latestRuns } = await getStatusData();

  return NextResponse.json({
    evModels: evCount,
    chargingStations: stationCount,
    latestRuns: latestRuns.map((run) => ({
      id: run.id,
      source: run.source.label,
      status: run.status,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      recordsFetched: run.recordsFetched,
      recordsUpserted: run.recordsUpserted,
      recordsFailed: run.recordsFailed,
    })),
  });
};

export const GET = async () => {
  try {
    await throwIfBudgetPaused("all");
    return await buildStatusResponse();
  } catch (error) {
    if (!(error instanceof DatabaseBudgetPausedError)) console.error("status: failed to read", error);
    return NextResponse.json({ error: "Status is not available right now." }, { status: 503 });
  }
};
