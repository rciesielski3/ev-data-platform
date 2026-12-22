import { buildStationQuality } from "@/features/charging/data-quality";
import { toFallbackStationDetail, type FallbackStationRecord } from "@/features/charging/fallback-stations";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";

type Snapshot = Awaited<ReturnType<typeof loadFallbackStations>>;

const canonicalMaps = new WeakMap<FallbackStationRecord[], Map<string, string>>();

const sortedUnique = (values: unknown) =>
  Array.isArray(values) ? [...new Set(values.map((value) => String(value).trim()))].sort() : [];

const buildVisibleContentKey = (record: FallbackStationRecord, asOf: Date) => {
  const { pool, resolvedPaymentMethods, resolvedAuthMethods } = record.rawPayload ?? {};
  const { completeness } = buildStationQuality(toFallbackStationDetail(record, asOf), { asOf });

  return JSON.stringify([
    record.name?.trim() || record.externalCode?.trim(),
    record.operator?.name,
    record.operator?.normalizedName,
    record.address,
    record.city,
    record.province,
    record.latitude,
    record.longitude,
    record.connectors
      .map(({ connectorType, powerKw }) => JSON.stringify([connectorType, powerKw]))
      .sort(),
    pool?.accessibility,
    pool?.operating_hours,
    pool?.closing_hours,
    sortedUnique(resolvedPaymentMethods),
    sortedUnique(resolvedAuthMethods),
    completeness.missingFields,
  ]);
};

const buildCanonicalMap = ({ generatedAt, stations }: Snapshot) => {
  const asOf = new Date(generatedAt);
  const representatives = new Map<string, string>();
  const keyed = stations.flatMap((record) =>
    record.dbId && record.rawPayload ? [{ dbId: record.dbId, key: buildVisibleContentKey(record, asOf) }] : [],
  );

  for (const { dbId, key } of keyed) {
    const current = representatives.get(key);
    if (!current || dbId < current) representatives.set(key, dbId);
  }

  return new Map(keyed.map(({ dbId, key }) => [dbId, representatives.get(key) ?? dbId]));
};

export const resolveCanonicalStationId = (snapshot: Snapshot, dbId: string) => {
  let canonicalMap = canonicalMaps.get(snapshot.stations);
  if (!canonicalMap) {
    canonicalMap = buildCanonicalMap(snapshot);
    canonicalMaps.set(snapshot.stations, canonicalMap);
  }

  return canonicalMap.get(dbId) ?? dbId;
};

export const omitDuplicateStations = <T extends { id: string }>(snapshot: Snapshot, stations: T[]) => {
  const databaseIds = new Set(stations.map(({ id }) => id));

  return stations.filter(({ id }) => {
    const canonicalId = resolveCanonicalStationId(snapshot, id);
    return canonicalId === id || !databaseIds.has(canonicalId);
  });
};
