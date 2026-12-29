import { getMaxPlausiblePowerKw } from "@/features/charging/connectors";
import { formatStationOperatorLabel } from "@/features/charging/station-search";

export type NearbyStation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  operator: string;
  connectors: Array<[type: string, powerKw: number | null]>;
  province: string | null;
  payments: number;
};

export type NearbyResult = NearbyStation & { distanceKm: number; maxPowerKw: number | null };

export type Coordinates = { latitude: number; longitude: number };

export type PaymentFilter = "card" | "online";

export type NearbyFilters = { connector?: string; minPowerKw?: number; operator?: string; payment?: PaymentFilter };

const PAYMENT_BITS: Record<PaymentFilter, number> = { card: 1, online: 2 };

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
  province: string | null;
  acceptedPaymentMethods: readonly string[];
}): NearbyStation => ({
  id: station.id,
  name: station.name?.trim() || station.externalCode?.trim() || "Charging station",
  latitude: station.latitude,
  longitude: station.longitude,
  operator: formatStationOperatorLabel(station.operator),
  connectors: [
    ...new Map(
      [...station.connectors]
        .sort((a, b) => (b.powerKw ?? -1) - (a.powerKw ?? -1) || a.connectorType.localeCompare(b.connectorType))
        .map(({ connectorType, powerKw }): NearbyStation["connectors"][number] => [connectorType, powerKw])
        .map((connector) => [connector.join("|"), connector]),
    ).values(),
  ],
  province: station.province,
  payments:
    (station.acceptedPaymentMethods.includes("PAYMENT_CARD") ? PAYMENT_BITS.card : 0) |
    (station.acceptedPaymentMethods.includes("ONLINE_PAYMENT") ? PAYMENT_BITS.online : 0),
});

// Cached without property names: unstable_cache silently skips entries over 2 MB.
export const packStations = (stations: readonly NearbyStation[]) =>
  stations.map(
    ({ id, name, latitude, longitude, operator, connectors, province, payments }) =>
      [id, name, latitude, longitude, operator, connectors, province, payments] as const,
  );

export const unpackStations = (packed: ReturnType<typeof packStations>): NearbyStation[] =>
  packed.map(([id, name, latitude, longitude, operator, connectors, province, payments]) => ({
    id,
    name,
    latitude,
    longitude,
    operator,
    connectors,
    province,
    payments,
  }));

const matchesFilters = (station: NearbyStation, { connector, minPowerKw, operator, payment }: NearbyFilters) => {
  if (operator && station.operator !== operator) return false;
  if (payment && !(station.payments & PAYMENT_BITS[payment])) return false;
  if (!connector && !minPowerKw) return true;

  return station.connectors.some(
    ([type, powerKw]) =>
      (!connector || type.toLowerCase() === connector.toLowerCase()) &&
      (!minPowerKw || (powerKw ?? 0) >= minPowerKw),
  );
};

export const filterMapStations = (
  stations: readonly NearbyStation[],
  { province, ...filters }: NearbyFilters & { province?: string },
): NearbyStation[] =>
  stations.filter(
    (station) =>
      (!province || station.province?.toLocaleLowerCase("pl") === province.toLocaleLowerCase("pl")) &&
      matchesFilters(station, filters),
  );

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
