import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

import { toNearbyStation } from "@/features/charging/nearby-stations";
import { throwIfBudgetPaused } from "@/lib/budget/budget-level";
import { DATA_REVALIDATE_SECONDS } from "@/lib/db/cache-ttl";
import { isDatabaseUnavailableError } from "@/lib/db/database-unavailable";
import { prisma } from "@/lib/db/prisma";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";

export const dynamic = "force-dynamic";

const getNearbyIndex = unstable_cache(
  async () => {
    const stations = await prisma.chargingStation.findMany({
      select: {
        id: true,
        name: true,
        externalCode: true,
        latitude: true,
        longitude: true,
        operator: { select: { name: true, normalizedName: true } },
        connectors: { select: { connectorType: true, powerKw: true } },
      },
    });

    return stations.map(toNearbyStation);
  },
  ["nearby-station-index"],
  { revalidate: DATA_REVALIDATE_SECONDS },
);

const respond = (stations: ReturnType<typeof toNearbyStation>[], cdnSeconds: number) =>
  NextResponse.json(
    { stations },
    { headers: { "Cache-Control": `public, s-maxage=${cdnSeconds}, stale-while-revalidate=86400` } },
  );

export const GET = async () => {
  try {
    await throwIfBudgetPaused("all");
    return respond(await getNearbyIndex(), 3600);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.warn("nearby-index: database unavailable, serving snapshot");
    const snapshot = await loadFallbackStations();
    return respond(
      snapshot.stations.map((station) => toNearbyStation({ ...station, id: station.dbId ?? station.id })),
      300,
    );
  }
};
