import type { Prisma } from "@prisma/client";

import { sampleLocations } from "@/features/charging/station-map";
import { prisma } from "@/lib/db/prisma";

const orderBy: Prisma.ChargingStationOrderByWithRelationInput[] = [
  { province: "asc" },
  { city: "asc" },
  { name: "asc" },
  { updatedAt: "desc" },
  { id: "asc" },
];

export const findSampledMapStations = async (where: Prisma.ChargingStationWhereInput, limit: number) => {
  const matching = await prisma.chargingStation.findMany({
    where,
    select: { id: true, latitude: true, longitude: true },
    orderBy,
  });

  const stations = await prisma.chargingStation.findMany({
    where: { id: { in: sampleLocations(matching, limit).map(({ id }) => id) } },
    select: {
      id: true,
      name: true,
      latitude: true,
      longitude: true,
      province: true,
      operator: { select: { name: true, normalizedName: true } },
      connectors: {
        select: { connectorType: true, powerKw: true },
        orderBy: [{ powerKw: "desc" }, { connectorType: "asc" }],
      },
    },
    orderBy,
  });

  return { stations, total: matching.length };
};
