import { getMaxPlausiblePowerKw } from "@/features/charging/connectors";
import { formatStationOperatorLabel } from "@/features/charging/station-search";

export type NearbyStation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  operator: string;
  connectors: Array<[type: string, powerKw: number | null]>;
};

export type NearbyResult = NearbyStation & { distanceKm: number; maxPowerKw: number | null };

export type Coordinates = { latitude: number; longitude: number };

export type NearbyFilters = { connector?: string; minPowerKw?: number };

const EARTH_RADIUS_KM = 6371;
const FAR_FROM_POLAND_KM = 100;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const distanceKm = (from: Coordinates, to: Coordinates) => {
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(haversine));
};

export const toNearbyStation = (station: {
  id: string;
  name: string | null;
  externalCode: string | null;
  latitude: number;
  longitude: number;
  operator: { name: string | null; normalizedName: string } | null;
  connectors: Array<{ connectorType: string; powerKw: number | null }>;
}): NearbyStation => ({
  id: station.id,
  name: station.name?.trim() || station.externalCode?.trim() || "Charging station",
  latitude: station.latitude,
  longitude: station.longitude,
  operator: formatStationOperatorLabel(station.operator),
  connectors: [
    ...new Map(
      station.connectors.map(({ connectorType, powerKw }): NearbyStation["connectors"][number] => [connectorType, powerKw])
        .map((connector) => [connector.join("|"), connector]),
    ).values(),
  ],
});

// Cached without property names: unstable_cache silently skips entries over 2 MB.
export const packStations = (stations: readonly NearbyStation[]) =>
  stations.map(
    ({ id, name, latitude, longitude, operator, connectors }) =>
      [id, name, latitude, longitude, operator, connectors] as const,
  );

export const unpackStations = (packed: ReturnType<typeof packStations>): NearbyStation[] =>
  packed.map(([id, name, latitude, longitude, operator, connectors]) => ({
    id,
    name,
    latitude,
    longitude,
    operator,
    connectors,
  }));

const matchesFilters = (station: NearbyStation, { connector, minPowerKw }: NearbyFilters) => {
  if (!connector && !minPowerKw) return true;

  return station.connectors.some(
    ([type, powerKw]) =>
      (!connector || type.toLowerCase() === connector.toLowerCase()) &&
      (!minPowerKw || (powerKw ?? 0) >= minPowerKw),
  );
};

export const findNearestStations = (
  stations: readonly NearbyStation[],
  origin: Coordinates,
  filters: NearbyFilters,
  limit = 10,
): NearbyResult[] =>
  stations
    .filter((station) => matchesFilters(station, filters))
    .map((station) => ({ station, distance: distanceKm(origin, station) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ station, distance }) => ({
      ...station,
      distanceKm: distance,
      maxPowerKw: getMaxPlausiblePowerKw(
        station.connectors.map(([connectorType, powerKw]) => ({ connectorType, powerKw })),
      ),
    }));

export const searchNearby = (
  stations: readonly NearbyStation[],
  origin: Coordinates,
  filters: NearbyFilters,
) => {
  const [closest] = findNearestStations(stations, origin, {}, 1);
  const isFar = Boolean(closest && closest.distanceKm > FAR_FROM_POLAND_KM);

  return { isFar, results: isFar ? [] : findNearestStations(stations, origin, filters) };
};

export const groupByPosition = (results: readonly NearbyResult[]): NearbyResult[][] => {
  const groups = new Map<string, NearbyResult[]>();

  for (const result of results) {
    const key = `${result.latitude},${result.longitude}`;
    groups.set(key, [...(groups.get(key) ?? []), result]);
  }

  return [...groups.values()];
};
