import type { NearbyStation, PaymentFilter } from "@/features/charging/nearby-stations";
import { parseStationMapFilters, type StationMapFilters, type StationMapParams } from "@/features/charging/station-map";

const OPERATOR_OPTION_MIN_STATIONS = 10;

export type MapOptions = { operators: string[]; provinces: string[]; connectors: string[] };

const sortedUnique = (values: Iterable<string>) => [...new Set(values)].sort((a, b) => a.localeCompare(b, "pl"));

export const buildMapOptions = (stations: readonly NearbyStation[]): MapOptions => {
  const perOperator = new Map<string, number>();
  for (const { operator } of stations) perOperator.set(operator, (perOperator.get(operator) ?? 0) + 1);

  return {
    operators: sortedUnique(
      [...perOperator]
        .filter(([operator, count]) => count >= OPERATOR_OPTION_MIN_STATIONS && operator !== "Unknown operator")
        .map(([operator]) => operator),
    ),
    provinces: sortedUnique(stations.flatMap(({ province }) => (province ? [province] : []))),
    connectors: sortedUnique(stations.flatMap(({ connectors }) => connectors.map(([type]) => type).filter(Boolean))),
  };
};

const isPaymentFilter = (value: unknown): value is PaymentFilter => value === "card" || value === "online";

// Anything outside the allowlists is dropped here, so the form, the map and "near me" agree.
export const resolveMapFilters = (params: StationMapParams, options: MapOptions): StationMapFilters => {
  const { operator, payment } = params;

  return {
    ...parseStationMapFilters(params),
    operator: typeof operator === "string" && options.operators.includes(operator) ? operator : undefined,
    payment: isPaymentFilter(payment) ? payment : undefined,
  };
};

export const toMapStation = (station: NearbyStation) => ({
  id: station.id,
  name: station.name === "Charging station" ? null : station.name,
  latitude: station.latitude,
  longitude: station.longitude,
  province: station.province,
  operator: { name: station.operator, normalizedName: station.operator },
  connectors: station.connectors.map(([connectorType, powerKw]) => ({ connectorType, powerKw })),
});
