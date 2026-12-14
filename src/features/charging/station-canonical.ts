import { buildStationCompletenessScore } from "@/features/charging/data-quality";
import { toFallbackStationDetail, type FallbackStationRecord } from "@/features/charging/fallback-stations";

const canonicalMaps = new WeakMap<FallbackStationRecord[], Map<string, string>>();

const sortedUnique = (values: unknown) =>
  Array.isArray(values) ? [...new Set(values.map((value) => String(value).trim()))].sort() : [];

const buildVisibleContentKey = (record: FallbackStationRecord) => {
  const { pool, resolvedPaymentMethods, resolvedAuthMethods } = record.rawPayload ?? {};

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
      .map(({ connectorType, powerKw, cableAttached }) => JSON.stringify([connectorType, powerKw, cableAttached]))
      .sort(),
    pool?.accessibility,
    pool?.operating_hours,
    pool?.closing_hours,
    sortedUnique(resolvedPaymentMethods),
    sortedUnique(resolvedAuthMethods),
    buildStationCompletenessScore(toFallbackStationDetail(record, new Date(0))).missingFields,
  ]);
};

const buildCanonicalMap = (records: FallbackStationRecord[]) => {
  const representatives = new Map<string, string>();
  const keyed = records.flatMap((record) =>
    record.dbId && record.rawPayload ? [{ dbId: record.dbId, key: buildVisibleContentKey(record) }] : [],
  );

  for (const { dbId, key } of keyed) {
    const current = representatives.get(key);
    if (!current || dbId < current) representatives.set(key, dbId);
  }

  return new Map(keyed.map(({ dbId, key }) => [dbId, representatives.get(key) ?? dbId]));
};

export const resolveCanonicalStationId = (records: FallbackStationRecord[], dbId: string) => {
  let canonicalMap = canonicalMaps.get(records);
  if (!canonicalMap) {
    canonicalMap = buildCanonicalMap(records);
    canonicalMaps.set(records, canonicalMap);
  }

  return canonicalMap.get(dbId) ?? dbId;
};
