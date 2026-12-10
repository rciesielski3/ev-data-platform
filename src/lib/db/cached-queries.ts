import { cache } from "react";

import { DATA_REVALIDATE_SECONDS } from "@/lib/db/cache-ttl";
import { unstable_cache } from "next/cache";

import {
  buildProvinceIntelligenceRows,
  type ProvinceIntelligenceRow,
} from "@/features/charging/province-intelligence";
import {
  buildOperatorPages,
  type OperatorPage,
} from "@/features/charging/operator-pages";
import {
  buildOperatorIntelligenceRows,
  type OperatorIntelligenceRow,
} from "@/features/charging/operator-intelligence";
import type { CorridorStationInput } from "@/features/corridors/gap-detection";
import { prisma } from "@/lib/db/prisma";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";

/**
 * Fetches every charging station with the fields needed for province-level
 * aggregation and builds the province intelligence rows. Cached across
 * requests for one hour so visitors do not trigger a full station scan.
 *
 * @deprecated Use snapshot reads from daily precomputed snapshots instead.
 */
export const getProvinceIntelligenceRows = unstable_cache(
  async (): Promise<ProvinceIntelligenceRow[]> => {
    const stations = await prisma.chargingStation.findMany({
      select: {
        province: true,
        operator: {
          select: {
            name: true,
            normalizedName: true,
          },
        },
        connectors: {
          select: {
            powerKw: true,
            connectorType: true,
          },
        },
      },
      orderBy: [{ province: "asc" }, { city: "asc" }, { name: "asc" }],
    });

    return buildProvinceIntelligenceRows(stations);
  },
  ["province-intelligence-rows-v2"],
  { revalidate: DATA_REVALIDATE_SECONDS },
);

/**
 * Fetches every charging station with the fields needed for operator-level
 * aggregation and builds the operator intelligence rows. Cached across
 * requests for one hour so visitors do not trigger a full station scan.
 *
 * @deprecated Use snapshot reads from daily precomputed snapshots instead.
 */
export const getOperatorIntelligenceRows = unstable_cache(
  async (): Promise<OperatorIntelligenceRow[]> => {
    const stations = await prisma.chargingStation.findMany({
      select: {
        id: true,
        name: true,
        province: true,
        operator: {
          select: {
            name: true,
            normalizedName: true,
          },
        },
        connectors: {
          select: {
            id: true,
            powerKw: true,
            connectorType: true,
          },
        },
      },
      orderBy: [{ city: "asc" }, { name: "asc" }, { updatedAt: "desc" }],
    });

    return buildOperatorIntelligenceRows(stations);
  },
  ["operator-intelligence-rows-v2"],
  { revalidate: DATA_REVALIDATE_SECONDS },
);

export const getOperatorPages = unstable_cache(
  async (): Promise<OperatorPage[]> => {
    const stations = await prisma.chargingStation.findMany({
      select: {
        id: true,
        name: true,
        city: true,
        province: true,
        operator: { select: { name: true, normalizedName: true } },
        connectors: { select: { connectorType: true, powerKw: true } },
      },
      orderBy: { id: "asc" },
    });

    return buildOperatorPages(stations);
  },
  ["operator-pages-v2"],
  { revalidate: 86400 },
);

/**
 * Reads every charging station's coordinates and connector power for corridor
 * gap analysis from the bundled snapshot, so it never wakes the database.
 */
export const getCorridorStations = cache(async (): Promise<CorridorStationInput[]> => {
  const { stations } = await loadFallbackStations();

  return stations.map(({ latitude, longitude, connectors }) => ({
    latitude,
    longitude,
    connectors: connectors.map(({ powerKw, connectorType }) => ({ powerKw, connectorType })),
  }));
});
