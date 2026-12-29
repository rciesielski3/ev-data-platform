import type { Prisma } from "@prisma/client";

import {
  formatConnectorLabel,
  getMaxPlausiblePowerKw,
} from "@/features/charging/connectors";
import {
  classifyGroupPower,
  type StationPowerClass,
} from "@/features/charging/station-map-power";
import {
  cleanConnectorFilter,
  cleanProvinceFilter,
  formatStationOperatorLabel,
  parseMinPowerKw,
} from "@/features/charging/station-search";

export type StationMapParams = {
  province?: string | string[];
  connector?: string | string[];
  minPowerKw?: string | string[];
};

export type StationMapFilters = {
  province?: string;
  connector?: string;
  minPowerKw?: number;
};

export type StationMapInput = {
  id: string;
  name: string | null;
  latitude: number;
  longitude: number;
  province: string | null;
  operator: {
    name: string | null;
    normalizedName: string;
  } | null;
  connectors: Array<{
    connectorType: string | null | undefined;
    powerKw: number | null | undefined;
  }>;
};

export const MAP_GROUP_STATION_LIMIT = 5;

const MARKER_PRECISION = 3;

export type StationMapDto = ReturnType<typeof formatStationMapDto>;

export type StationMapGroupStation = Pick<StationMapDto, "id" | "name">;

export type StationMapGroup = {
  id: string;
  latitude: number;
  longitude: number;
  stationCount: number;
  distinctStationCount: number;
  powerClass: StationPowerClass;
  maxPowerKw: number | null;
  connectorLabels: string[];
  operatorNames: string[];
  stations: StationMapGroupStation[];
};

const UNKNOWN = "Unknown";

const displayValue = (value: string | null | undefined) =>
  value?.trim() || UNKNOWN;

const uniqueConnectorLabels = (
  connectors: StationMapInput["connectors"],
): string[] => {
  const seenLabels = new Set<string>();
  const labels: string[] = [];

  for (const connector of connectors) {
    const label = formatConnectorLabel(connector.connectorType);

    if (seenLabels.has(label)) {
      continue;
    }

    seenLabels.add(label);
    labels.push(label);
  }

  return labels;
};

const roundToPrecision = (value: number, precision: number) => {
  const factor = 10 ** precision;

  return Math.round(value * factor) / factor;
};

const coordinateBucket = (
  latitude: number,
  longitude: number,
  precision: number,
) =>
  `${roundToPrecision(latitude, precision).toFixed(precision)}:${roundToPrecision(
    longitude,
    precision,
  ).toFixed(precision)}`;

const pushUnique = (values: string[], value: string) => {
  if (!values.includes(value)) {
    values.push(value);
  }
};

// Taking the first N of a province-ordered list would leave whole regions without markers.
export const sampleEvenly = <T>(items: readonly T[], limit: number): readonly T[] =>
  items.length <= limit
    ? items
    : Array.from({ length: limit }, (_, index) => items[Math.floor((index * items.length) / limit)]);

// A marker stands for every station at one spot, so sample spots, not single stations.
export const sampleLocations = <T extends { latitude: number; longitude: number }>(
  stations: readonly T[],
  limit: number,
): readonly T[] => {
  if (stations.length <= limit) return stations;

  const locations = new Map<string, T[]>();

  for (const station of stations) {
    const key = coordinateBucket(station.latitude, station.longitude, MARKER_PRECISION);
    locations.set(key, [...(locations.get(key) ?? []), station]);
  }

  const groups = [...locations.values()];
  let count = Math.min(groups.length, limit);
  let sample = sampleEvenly(groups, count).flat();

  while (sample.length > limit && count > 1) {
    count = Math.max(1, Math.floor((count * limit) / sample.length));
    sample = sampleEvenly(groups, count).flat();
  }

  return sample.slice(0, limit);
};

export const parseStationMapFilters = (
  params: StationMapParams,
): StationMapFilters => ({
  province: cleanProvinceFilter(params.province),
  connector: cleanConnectorFilter(params.connector),
  minPowerKw: parseMinPowerKw(params.minPowerKw),
});

export const buildStationMapWhere = (
  filters: StationMapFilters,
): Prisma.ChargingStationWhereInput => {
  const and: Prisma.ChargingStationWhereInput[] = [];

  if (filters.province) {
    and.push({
      province: {
        equals: filters.province,
        mode: "insensitive",
      },
    });
  }

  if (filters.connector || filters.minPowerKw) {
    and.push({
      connectors: {
        some: {
          ...(filters.connector
            ? {
                connectorType: {
                  equals: filters.connector,
                  mode: "insensitive",
                },
              }
            : {}),
          ...(filters.minPowerKw
            ? { powerKw: { gte: filters.minPowerKw } }
            : {}),
        },
      },
    });
  }

  return and.length > 0 ? { AND: and } : {};
};

export const formatStationMapDto = (station: StationMapInput) => ({
  id: station.id,
  name: displayValue(station.name),
  operatorName: formatStationOperatorLabel(station.operator),
  latitude: station.latitude,
  longitude: station.longitude,
  province: displayValue(station.province),
  maxPowerKw: getMaxPlausiblePowerKw(station.connectors),
  connectorLabels: uniqueConnectorLabels(station.connectors),
});

export const groupStationMapDtos = (
  stations: StationMapDto[],
  coordinatePrecision = MARKER_PRECISION,
): StationMapGroup[] => {
  const groupsByCoordinate = new Map<
    string,
    {
      latitudeTotal: number;
      longitudeTotal: number;
      connectorLabels: string[];
      operatorNames: string[];
      stations: StationMapDto[];
    }
  >();

  const deduplicateStations = (stations: StationMapDto[]) =>
    Array.from(
      new Map(
        stations.map((station) => [
          [
            station.name,
            station.operatorName,
            station.maxPowerKw,
            station.connectorLabels.join(","),
          ].join("|"),
          station,
        ]),
      ).values(),
    );

  for (const station of stations) {
    const groupId = coordinateBucket(
      station.latitude,
      station.longitude,
      coordinatePrecision,
    );
    const group = groupsByCoordinate.get(groupId) ?? {
      latitudeTotal: 0,
      longitudeTotal: 0,
      connectorLabels: [],
      operatorNames: [],
      stations: [],
    };

    group.latitudeTotal += station.latitude;
    group.longitudeTotal += station.longitude;
    group.stations.push(station);
    pushUnique(group.operatorNames, station.operatorName);

    for (const label of station.connectorLabels) {
      pushUnique(group.connectorLabels, label);
    }

    groupsByCoordinate.set(groupId, group);
  }

  return Array.from(groupsByCoordinate.entries()).map(([id, group]) => {
    const stations = deduplicateStations(group.stations);
    const powers = stations
      .map((station) => station.maxPowerKw)
      .filter((power): power is number => typeof power === "number");

    return {
      id,
      latitude: roundToPrecision(
        group.latitudeTotal / group.stations.length,
        5,
      ),
      longitude: roundToPrecision(
        group.longitudeTotal / group.stations.length,
        5,
      ),
      stationCount: group.stations.length,
      maxPowerKw: powers.length > 0 ? Math.max(...powers) : null,
      connectorLabels: group.connectorLabels,
      operatorNames: group.operatorNames,
      distinctStationCount: stations.length,
      powerClass: classifyGroupPower({ stations }),
      stations: [...stations]
        .sort((a, b) => (b.maxPowerKw ?? -1) - (a.maxPowerKw ?? -1))
        .slice(0, MAP_GROUP_STATION_LIMIT)
        .map((station) => ({ id: station.id, name: station.name })),
    };
  });
};
