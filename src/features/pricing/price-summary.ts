import {
  getConnectorCurrentType,
  getMaxPlausiblePowerKw,
} from "@/features/charging/connectors";
import { HPC_POWER_KW } from "@/features/charging/province-intelligence";
import { mapEipaInterfaceIds } from "@/lib/normalizers/charging";
import type {
  EipaDynamicPoint,
  EipaPoint,
  EipaPool,
  EipaStation,
} from "@/lib/sources/eipa/types";

type PowerClass = "ac" | "dc" | "hpc";

type PriceStat = {
  points: number;
  median: number;
  p10: number;
  p90: number;
};

type ClassValues = Record<PowerClass, number[]>;

type ClassStats = Partial<Record<PowerClass, PriceStat>>;

export type PriceSummary = {
  overall: PriceStat | null;
  byPowerClass: Record<PowerClass, PriceStat | null>;
  byOperator: Record<string, ClassStats>;
  byProvince: Record<string, ClassStats>;
  perMinute: { points: number; median: number } | null;
  unclassifiedPoints: number;
  droppedPoints: { noKwhPrice: number; implausible: number; stale: number };
};

const MIN_PRICE = 0.5;
const MAX_PRICE = 6;
const DEFAULT_MAX_AGE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;
const AC_MAX_KW = 22;
const MIN_GROUP_POINTS = 5;

const percentile = (sorted: number[], fraction: number) => {
  const position = (sorted.length - 1) * fraction;
  const lower = sorted[Math.floor(position)];
  const upper = sorted[Math.ceil(position)];
  const value = lower + (upper - lower) * (position - Math.floor(position));

  return Math.round(value * 1000) / 1000;
};

const sortNumbers = (values: number[]) => [...values].sort((a, b) => a - b);

const toStat = (values: number[]): PriceStat | null => {
  if (values.length === 0) return null;

  const sorted = sortNumbers(values);

  return {
    points: sorted.length,
    median: percentile(sorted, 0.5),
    p10: percentile(sorted, 0.1),
    p90: percentile(sorted, 0.9),
  };
};

const getNewestEntries = (
  prices: EipaDynamicPoint["prices"],
  unit: "kWh" | "min",
) => {
  const entries = (prices ?? [])
    .filter((entry) => entry.unit === unit)
    .map((entry) => ({
      value: Number(entry.price),
      time: Date.parse(entry.ts),
    }))
    .filter((entry) => Number.isFinite(entry.time));

  const newest = entries.reduce((max, entry) => Math.max(max, entry.time), 0);

  return entries.filter((entry) => entry.time === newest);
};

const medianOf = (values: number[]) => percentile(sortNumbers(values), 0.5);

const resolvePointPrice = (
  prices: EipaDynamicPoint["prices"],
  oldestTime: number,
): number | keyof PriceSummary["droppedPoints"] => {
  const entries = getNewestEntries(prices, "kWh");

  if (entries.length === 0) return "noKwhPrice";
  if (entries[0].time < oldestTime) return "stale";

  const values = entries
    .map((entry) => entry.value)
    .filter((value) => value >= MIN_PRICE && value <= MAX_PRICE);

  return values.length > 0 ? medianOf(values) : "implausible";
};

const resolvePointMinutePrice = (
  prices: EipaDynamicPoint["prices"],
  oldestTime: number,
) => {
  const values = getNewestEntries(prices, "min")
    .filter((entry) => entry.time >= oldestTime)
    .map((entry) => entry.value)
    .filter((value) => Number.isFinite(value) && value > 0);

  return values.length > 0 ? medianOf(values) : null;
};

const getPowerClass = (point: EipaPoint): PowerClass | null => {
  const connectors = point.connectors.flatMap((connector) =>
    mapEipaInterfaceIds(connector.interfaces).map((connectorType) => ({
      connectorType,
      powerKw: connector.power,
    })),
  );
  const powerKw = getMaxPlausiblePowerKw(connectors);

  if (powerKw === null) return null;

  const isAcOnly = connectors.every(
    ({ connectorType }) => getConnectorCurrentType(connectorType) === "AC",
  );

  if (isAcOnly) return "ac";
  if (powerKw >= HPC_POWER_KW) return "hpc";

  return powerKw > AC_MAX_KW ? "dc" : "ac";
};

const addToGroup = (
  groups: Map<string, ClassValues>,
  key: string,
  powerClass: PowerClass,
  price: number,
) => {
  const group = groups.get(key) ?? { ac: [], dc: [], hpc: [] };

  group[powerClass].push(price);
  groups.set(key, group);
};

const toGroupStats = (
  groups: Map<string, ClassValues>,
): Record<string, ClassStats> =>
  Object.fromEntries(
    [...groups].flatMap(([key, classes]) => {
      const stats = Object.entries(classes)
        .filter(([, values]) => values.length >= MIN_GROUP_POINTS)
        .map(([powerClass, values]) => [powerClass, toStat(values)]);

      return stats.length > 0 ? [[key, Object.fromEntries(stats)]] : [];
    }),
  );

export const buildPriceSummary = (input: {
  dynamic: EipaDynamicPoint[];
  points: EipaPoint[];
  stations: EipaStation[];
  pools: EipaPool[];
  now: Date;
  maxAgeDays?: number;
}): PriceSummary => {
  const oldestTime =
    input.now.getTime() - (input.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS) * DAY_MS;
  const pointsById = new Map(input.points.map((point) => [point.id, point]));
  const stationsById = new Map(
    input.stations.map((station) => [station.id, station]),
  );
  const poolsById = new Map(input.pools.map((pool) => [pool.id, pool]));

  const all: number[] = [];
  const byClass: ClassValues = { ac: [], dc: [], hpc: [] };
  const byOperator = new Map<string, ClassValues>();
  const byProvince = new Map<string, ClassValues>();
  const perMinute: number[] = [];
  let unclassifiedPoints = 0;
  const droppedPoints = { noKwhPrice: 0, implausible: 0, stale: 0 };

  for (const { point_id, prices } of input.dynamic) {
    const point = pointsById.get(point_id);
    const station = point && stationsById.get(point.station_id);

    if (!point || station?.type !== "E") continue;

    const price = resolvePointPrice(prices, oldestTime);

    if (typeof price !== "number") {
      droppedPoints[price] += 1;
      continue;
    }

    all.push(price);

    const minutePrice = resolvePointMinutePrice(prices, oldestTime);

    if (minutePrice !== null) perMinute.push(minutePrice);

    const powerClass = getPowerClass(point);

    if (!powerClass) {
      unclassifiedPoints += 1;
      continue;
    }

    byClass[powerClass].push(price);

    const province = station.location?.province;

    if (province) addToGroup(byProvince, province, powerClass, price);

    const pool = poolsById.get(station.pool_id);

    if (pool) {
      addToGroup(byOperator, String(pool.operator_id), powerClass, price);
    }
  }

  return {
    overall: toStat(all),
    byPowerClass: {
      ac: toStat(byClass.ac),
      dc: toStat(byClass.dc),
      hpc: toStat(byClass.hpc),
    },
    byOperator: toGroupStats(byOperator),
    byProvince: toGroupStats(byProvince),
    perMinute:
      perMinute.length > 0
        ? { points: perMinute.length, median: medianOf(perMinute) }
        : null,
    unclassifiedPoints,
    droppedPoints,
  };
};
