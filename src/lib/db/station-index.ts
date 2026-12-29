import { unstable_cache } from "next/cache";

import { packStations, toNearbyStation, unpackStations, type NearbyStation } from "@/features/charging/nearby-stations";
import { throwIfBudgetPaused } from "@/lib/budget/budget-level";
import { DATA_REVALIDATE_SECONDS } from "@/lib/db/cache-ttl";
import { isDatabaseUnavailableError } from "@/lib/db/database-unavailable";
import { prisma } from "@/lib/db/prisma";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";

class EmptyIndexError extends Error {}

const getCachedIndex = unstable_cache(
  async () => {
    // Province first: the map samples this list evenly when it is over the marker limit.
    const stations = await prisma.chargingStation.findMany({
      select: {
        id: true,
        name: true,
        externalCode: true,
        latitude: true,
        longitude: true,
        province: true,
        acceptedPaymentMethods: true,
        operator: { select: { name: true, normalizedName: true } },
        connectors: { select: { connectorType: true, powerKw: true } },
      },
      orderBy: [{ province: "asc" }, { city: "asc" }, { name: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
    });

    // Thrown so that unstable_cache does not keep an empty index for a day.
    if (stations.length === 0) throw new EmptyIndexError();

    return packStations(stations.map(toNearbyStation));
  },
  ["nearby-station-index-v2"],
  { revalidate: DATA_REVALIDATE_SECONDS },
);

// Missing values go last, as in the database order.
const compareText = (a: string | null, b: string | null) =>
  a === null || b === null ? Number(a === null) - Number(b === null) : a.localeCompare(b, "pl");

export const getStationIndex = async (): Promise<{ stations: NearbyStation[]; isFallback: boolean }> => {
  try {
    await throwIfBudgetPaused("all");
    return { stations: unpackStations(await getCachedIndex()), isFallback: false };
  } catch (error) {
    if (!(error instanceof EmptyIndexError) && !isDatabaseUnavailableError(error)) throw error;
    console.warn("station-index: no database data, serving snapshot");
    const snapshot = await loadFallbackStations();
    const stations = [...snapshot.stations]
      .sort((a, b) => compareText(a.province, b.province) || compareText(a.city, b.city) || compareText(a.name, b.name))
      .map((station) => toNearbyStation({ ...station, id: station.dbId ?? station.id }));

    return { stations, isFallback: true };
  }
};
