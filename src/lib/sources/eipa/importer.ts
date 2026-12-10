import { IngestionStatus, Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { captureSnapshot } from "@/lib/snapshots/capture-snapshot";
import { deleteExpiredSnapshots } from "@/lib/snapshots/delete-expired-snapshots";
import {
  checkForRecordCountRegression,
  ensureDataSource,
  finishIngestionRun,
  startIngestionRun,
} from "@/lib/sources/ingestion";
import { DATA_SOURCES } from "@/lib/sources/constants";
import {
  fetchEipaDictionary,
  fetchEipaOperators,
  fetchEipaPoints,
  fetchEipaPools,
  fetchEipaStations,
} from "@/lib/sources/eipa/fetch";
import { normalizeEipaStations } from "@/lib/sources/eipa/normalize";
import {
  getPruneSkipReason,
  getStaleStationIds,
  getTruncatedFetchReason,
  isPruneDryRun,
} from "@/lib/sources/eipa/prune";
import { getStationRekeys } from "@/lib/sources/eipa/rekey";
import type {
  EipaDictionary,
  EipaOperator,
  EipaStation,
  NormalizedChargingStation,
} from "@/lib/sources/eipa/types";
import {
  validateChargingStations,
  type ValidationIssue,
} from "@/lib/validators/charging";
import {
  findUnknownEipaAuthMethodIds,
  findUnknownEipaPaymentMethodIds,
} from "@/lib/validators/payment-auth";

import { checkPerCapitaRegressions, checkStationCountRegression, type ProvinceMetricsSnapshot } from "@/lib/monitoring/regression-detection";
import { notifyPerCapitaRegression, notifyStationCountRegression } from "@/lib/slack/notify";
import { getProvincePopulationAndArea } from "@/features/charging/province-population";

const SOURCE_NAME = DATA_SOURCES.EIPA.key;
const PROGRESS_STEP = 100;
const UPSERT_BATCH_SIZE = 20;
const PRUNE_BATCH_SIZE = 1000;

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const getImportLimit = () => {
  const value = Number(process.env.EIPA_IMPORT_LIMIT ?? 0);
  return Number.isFinite(value) && value > 0 ? value : null;
};

// The operator export is an enrichment lookup: operator-name resolution
// already has a fallback chain (table -> pool.operator_name -> placeholder),
// so a failure to fetch operators should degrade gracefully rather than
// abort the entire import (which would otherwise import 0 stations even
// though pools/stations/points all fetched successfully).
const fetchEipaOperatorsSafely = async (): Promise<{
  data: EipaOperator[];
  generated: string | null;
}> => {
  try {
    return await fetchEipaOperators();
  } catch (error) {
    console.warn(
      "[EIPA] operators fetch failed; continuing without operator enrichment:",
      error instanceof Error ? error.message : error,
    );
    return { data: [], generated: null };
  }
};

// Same rationale as fetchEipaOperatorsSafely: payment/auth method labels are
// an enrichment of station.payment_methods / station.authentication_methods
// (which are stored regardless), so a dictionary fetch failure should leave
// those codes unresolved for this run rather than abort the whole import.
const fetchEipaDictionarySafely = async (): Promise<EipaDictionary> => {
  try {
    return await fetchEipaDictionary();
  } catch (error) {
    console.warn(
      "[EIPA] dictionary fetch failed; continuing without payment/auth method enrichment:",
      error instanceof Error ? error.message : error,
    );
    return { station_payment_method: [], station_authentication_method: [] };
  }
};

// payment_methods / authentication_methods carry dictionary ids that aren't
// in our enum maps (EIPA_PAYMENT_METHOD_MAP / EIPA_AUTH_METHOD_MAP) yet, e.g.
// if EIPA adds a new dictionary entry. Those ids are dropped during
// normalization rather than rejecting the station, so this just surfaces
// them as a warning for visibility.
const warnAboutUnknownPaymentAuthIds = (stations: EipaStation[]) => {
  const unknownPaymentIds = new Set<number>();
  const unknownAuthIds = new Set<number>();

  for (const station of stations) {
    for (const id of findUnknownEipaPaymentMethodIds(station.payment_methods)) {
      unknownPaymentIds.add(id);
    }
    for (const id of findUnknownEipaAuthMethodIds(station.authentication_methods)) {
      unknownAuthIds.add(id);
    }
  }

  if (unknownPaymentIds.size > 0) {
    console.warn(
      "[EIPA] unknown payment method dictionary ids encountered:",
      Array.from(unknownPaymentIds).sort((a, b) => a - b),
    );
  }

  if (unknownAuthIds.size > 0) {
    console.warn(
      "[EIPA] unknown authentication method dictionary ids encountered:",
      Array.from(unknownAuthIds).sort((a, b) => a - b),
    );
  }
};

const upsertOperator = async (
  operator: NonNullable<NormalizedChargingStation["operator"]>,
  importedAt: Date,
) => {
  return prisma.chargingOperator.upsert({
    where: {
      sourceName_sourceRecordId: {
        sourceName: SOURCE_NAME,
        sourceRecordId: operator.sourceRecordId,
      },
    },
    create: {
      sourceName: SOURCE_NAME,
      sourceRecordId: operator.sourceRecordId,
      name: operator.name,
      normalizedName: operator.normalizedName,
      countryCode: "PL",
      sourceUrl: DATA_SOURCES.EIPA.url,
      importedAt,
      updatedAt: importedAt,
    },
    update: {
      name: operator.name,
      normalizedName: operator.normalizedName,
      updatedAt: importedAt,
    },
  });
};

// Many stations share the same operator (e.g. large chains like GreenWay or
// Lidl cluster hundreds of stations under one operator record), so upserting
// per-station inside the concurrent batch loop below would race multiple
// `chargingOperator.upsert()` calls against the same `sourceName_sourceRecordId`
// unique constraint. Resolving every unique operator once, sequentially,
// before the batches run avoids that race entirely.
const upsertUniqueOperators = async (
  stations: NormalizedChargingStation[],
  importedAt: Date,
): Promise<{
  operatorIdByRecordId: Map<string, string>;
  failed: Array<{ sourceRecordId: string; message: string }>;
}> => {
  const uniqueOperators = new Map<
    string,
    NonNullable<NormalizedChargingStation["operator"]>
  >();

  for (const station of stations) {
    if (station.operator) {
      uniqueOperators.set(station.operator.sourceRecordId, station.operator);
    }
  }

  const operatorIdByRecordId = new Map<string, string>();
  const failed: Array<{ sourceRecordId: string; message: string }> = [];

  for (const operator of uniqueOperators.values()) {
    try {
      const saved = await upsertOperator(operator, importedAt);
      operatorIdByRecordId.set(operator.sourceRecordId, saved.id);
    } catch (error) {
      failed.push({
        sourceRecordId: operator.sourceRecordId,
        message: error instanceof Error ? error.message : "Unknown operator upsert error",
      });
    }
  }

  return { operatorIdByRecordId, failed };
};

const upsertStation = async (
  station: NormalizedChargingStation,
  operatorId: string | null,
  importedAt: Date,
) => {
  const savedStation = await prisma.chargingStation.upsert({
    where: {
      sourceName_sourceRecordId: {
        sourceName: SOURCE_NAME,
        sourceRecordId: station.sourceRecordId,
      },
    },
    create: {
      sourceName: SOURCE_NAME,
      sourceRecordId: station.sourceRecordId,
      externalCode: station.externalCode,
      name: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      city: station.city,
      province: station.province,
      district: station.district,
      community: station.community,
      countryCode: "PL",
      address: station.address,
      postalCode: station.postalCode,
      operatorId,
      poolSourceId: station.poolSourceId,
      stationType: station.stationType,
      sourceUrl: DATA_SOURCES.EIPA.url,
      sourceUpdatedAt: station.sourceUpdatedAt,
      importedAt,
      updatedAt: importedAt,
      rawPayload: station.rawPayload as Prisma.InputJsonValue,
      acceptedPaymentMethods: station.acceptedPaymentMethods,
      authenticationTypes: station.authenticationTypes,
    },
    update: {
      externalCode: station.externalCode,
      name: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      city: station.city,
      province: station.province,
      district: station.district,
      community: station.community,
      address: station.address,
      postalCode: station.postalCode,
      operatorId,
      poolSourceId: station.poolSourceId,
      stationType: station.stationType,
      sourceUpdatedAt: station.sourceUpdatedAt,
      updatedAt: importedAt,
      rawPayload: station.rawPayload as Prisma.InputJsonValue,
      acceptedPaymentMethods: station.acceptedPaymentMethods,
      authenticationTypes: station.authenticationTypes,
    },
  });

  await prisma.chargingConnector.deleteMany({
    where: { stationId: savedStation.id },
  });

  if (station.connectors.length > 0) {
    await prisma.chargingConnector.createMany({
      data: station.connectors.map((connector) => ({
        stationId: savedStation.id,
        connectorType: connector.connectorType,
        powerKw: connector.powerKw,
        cableAttached: connector.cableAttached,
        chargingMode: connector.chargingMode,
        sourcePointId: connector.sourcePointId,
        sourceInterfaceIds: connector.sourceInterfaceIds,
        importedAt,
        updatedAt: importedAt,
      })),
    });
  }

  return savedStation;
};

type PruneResult =
  | { skipped: string }
  | { dryRun: boolean; stations: number; operators: number };

const getPreviousFetchedCount = async (sourceId: string) => {
  const previousRun = await prisma.ingestionRun.findFirst({
    where: {
      sourceId,
      status: { in: [IngestionStatus.SUCCESS, IngestionStatus.PARTIAL] },
      recordsFetched: { gt: 0 },
    },
    orderBy: { startedAt: "desc" },
    select: { recordsFetched: true },
  });
  return previousRun?.recordsFetched ?? null;
};

const pruneStaleStations = async (
  fetchedSourceRecordIds: string[],
): Promise<PruneResult> => {
  const dryRun = isPruneDryRun();
  const existing = await prisma.chargingStation.findMany({
    where: { sourceName: SOURCE_NAME, isManualOverride: false },
    select: { id: true, sourceRecordId: true },
  });
  const staleIds = getStaleStationIds(existing, fetchedSourceRecordIds);

  if (dryRun) {
    const operators = await prisma.chargingOperator.count({
      where: { sourceName: SOURCE_NAME, stations: { none: {} } },
    });
    console.log(
      `[EIPA] prune dry run: would delete ${staleIds.length}/${existing.length} stations not in this export (sample: ${staleIds.slice(0, 10).join(", ")}); ${operators} operators already have no stations`,
    );
    return { dryRun, stations: staleIds.length, operators };
  }

  let stations = 0;
  for (const ids of chunk(staleIds, PRUNE_BATCH_SIZE)) {
    const deleted = await prisma.chargingStation.deleteMany({
      where: { id: { in: ids } },
    });
    stations += deleted.count;
  }

  const { count: operators } = await prisma.chargingOperator.deleteMany({
    where: { sourceName: SOURCE_NAME, stations: { none: {} } },
  });

  console.log(
    `[EIPA] pruned ${stations}/${existing.length} stations not in this export and ${operators} operators left without stations`,
  );
  return { dryRun, stations, operators };
};

type RekeyResult = {
  heldBackRecordIds: Set<string>;
  retainedRecordIds: string[];
  failures: ValidationIssue[];
  deferredCount: number;
  summary:
    | { skipped: string; heldBack: number }
    | { dryRun: boolean; stations: number; failed: number };
};

const rekeyReassignedStations = async ({
  previousFetchedCount,
  exportStations,
  validStations,
  importStations,
}: {
  previousFetchedCount: number | null;
  exportStations: NormalizedChargingStation[];
  validStations: NormalizedChargingStation[];
  importStations: NormalizedChargingStation[];
}): Promise<RekeyResult> => {
  const existing = await prisma.chargingStation.findMany({
    where: { sourceName: SOURCE_NAME },
    select: {
      id: true,
      sourceRecordId: true,
      externalCode: true,
      isManualOverride: true,
      latitude: true,
      longitude: true,
    },
  });
  const matches = getStationRekeys({ existing, exportStations });
  const validIds = new Set(validStations.map((station) => station.sourceRecordId));
  const importIds = new Set(importStations.map((station) => station.sourceRecordId));
  const rekeys = matches.filter(
    (match) => match.isNearby && importIds.has(match.toSourceRecordId),
  );
  // An invalid station's coordinates cannot prove it is a different charger.
  const retainedRecordIds = matches
    .filter((match) => match.isNearby || !validIds.has(match.toSourceRecordId))
    .map((match) => match.fromSourceRecordId);

  const dryRun = isPruneDryRun();
  const skipReason = getTruncatedFetchReason({
    fetchedCount: exportStations.length,
    previousFetchedCount,
  });

  if (dryRun || skipReason) {
    console.log(
      skipReason
        ? `[EIPA] holding back ${rekeys.length} stations with a reassigned id: ${skipReason}`
        : `[EIPA] prune dry run: would re-key ${rekeys.length} stations with a reassigned id`,
    );
    return {
      heldBackRecordIds: new Set(rekeys.map((rekey) => rekey.toSourceRecordId)),
      retainedRecordIds,
      failures: [],
      deferredCount: rekeys.length,
      summary: skipReason
        ? { skipped: skipReason, heldBack: rekeys.length }
        : { dryRun, stations: rekeys.length, failed: 0 },
    };
  }

  const heldBackRecordIds = new Set<string>();
  const failures: ValidationIssue[] = [];

  for (const batch of chunk(rekeys, UPSERT_BATCH_SIZE)) {
    const updates = await Promise.allSettled(
      batch.map(async (rekey) => {
        await prisma.chargingStation.update({
          where: { id: rekey.id },
          data: { sourceRecordId: rekey.toSourceRecordId },
        });
      }),
    );

    for (const [i, update] of updates.entries()) {
      if (update.status === "rejected") {
        const { fromSourceRecordId, toSourceRecordId } = batch[i];
        heldBackRecordIds.add(toSourceRecordId);
        failures.push({
          sourceRecordId: toSourceRecordId,
          message: `Re-key from ${fromSourceRecordId} failed: ${
            update.reason instanceof Error ? update.reason.message : "Unknown error"
          }`,
        });
      }
    }
  }

  const stations = rekeys.length - failures.length;
  console.log(
    `[EIPA] re-keyed ${stations}/${rekeys.length} stations with a reassigned id`,
  );
  return {
    heldBackRecordIds,
    retainedRecordIds,
    failures,
    deferredCount: 0,
    summary: { dryRun, stations, failed: failures.length },
  };
};

export type EipaImportResult = {
  runId: string;
  fetched: number;
  upserted: number;
  failed: number;
  status: IngestionStatus;
  prune: PruneResult;
};


const calculateProvinceMetrics = async (): Promise<ProvinceMetricsSnapshot[]> => {
  const provinceCounts = await prisma.chargingStation.groupBy({
    by: ['province'],
    where: {
      sourceName: SOURCE_NAME,
      province: { not: null },
    },
    _count: true,
  });

  const metrics: ProvinceMetricsSnapshot[] = [];
  for (const row of provinceCounts) {
    if (!row.province) continue;
    const count = row._count;
    const popAndArea = getProvincePopulationAndArea(row.province);
    const stationsPer100k = popAndArea ? (count / popAndArea.population) * 100000 : null;
    const stationsPer1000Km2 = popAndArea ? (count / popAndArea.areaKm2) * 1000 : null;

    metrics.push({
      province: row.province,
      stationCount: count,
      stationsPer100k,
      stationsPer1000Km2,
    });
  }

  return metrics;
};

export const runEipaImport = async (): Promise<EipaImportResult> => {
  const source = await ensureDataSource(DATA_SOURCES.EIPA);
  const run = await startIngestionRun(source.id);
  const importedAt = new Date();
  const importLimit = getImportLimit();

  console.time("[EIPA] total import");

  try {
    const timedFetch = async <T>(label: string, fetcher: () => Promise<T>) => {
      console.time(label);
      try {
        return await fetcher();
      } finally {
        console.timeEnd(label);
      }
    };

    // Pools/stations/points/operators/dictionary have no interdependency, so
    // fetch them concurrently. The operators and dictionary fetches use their
    // *Safely wrappers, which degrade to empty data instead of throwing, so a
    // failure there can't abort the other fetches (and thus can't abort the
    // whole import).
    const [pools, stations, points, operators, dictionary] = await Promise.all([
      timedFetch("[EIPA] pools", fetchEipaPools),
      timedFetch("[EIPA] stations", fetchEipaStations),
      timedFetch("[EIPA] points", fetchEipaPoints),
      timedFetch("[EIPA] operators", fetchEipaOperatorsSafely),
      timedFetch("[EIPA] dictionary", fetchEipaDictionarySafely),
    ]);

    console.log("[EIPA] pools:", pools.data.length);
    console.log("[EIPA] stations:", stations.data.length);
    console.log("[EIPA] points:", points.data.length);
    console.log("[EIPA] operators:", operators.data.length);
    console.log(
      "[EIPA] dictionary payment methods:",
      dictionary.station_payment_method.length,
    );
    console.log(
      "[EIPA] dictionary auth methods:",
      dictionary.station_authentication_method.length,
    );

    warnAboutUnknownPaymentAuthIds(stations.data);

    const dynamic = { data: [] };

    console.time("[EIPA] normalize");
    const normalized = normalizeEipaStations({
      pools: pools.data,
      stations: stations.data,
      points: points.data,
      dynamicPoints: dynamic.data,
      operators: operators.data,
      dictionary,
    });
    console.timeEnd("[EIPA] normalize");
    console.log("[EIPA] normalized:", normalized.length);

    console.time("[EIPA] validate");
    const { valid, invalid } = validateChargingStations(normalized);
    console.timeEnd("[EIPA] validate");
    console.log("[EIPA] valid:", valid.length);
    console.log("[EIPA] invalid:", invalid.length);

    const stationsToImport = importLimit ? valid.slice(0, importLimit) : valid;

    if (importLimit) {
      console.log(
        `[EIPA] import limit enabled: ${stationsToImport.length}/${valid.length}`,
      );
    }

    console.time("[EIPA] operators");
    const { operatorIdByRecordId, failed: failedOperators } =
      await upsertUniqueOperators(stationsToImport, importedAt);
    console.timeEnd("[EIPA] operators");
    console.log(
      `[EIPA] unique operators upserted: ${operatorIdByRecordId.size}/${operatorIdByRecordId.size + failedOperators.length}`,
    );

    const failedOperatorRecordIds = new Set(
      failedOperators.map((failure) => failure.sourceRecordId),
    );
    invalid.push(...failedOperators);

    const previousFetchedCount = await getPreviousFetchedCount(source.id);
    const rekey = await rekeyReassignedStations({
      previousFetchedCount,
      exportStations: normalized,
      validStations: valid,
      importStations: stationsToImport,
    });
    invalid.push(...rekey.failures);
    const stationsToUpsert = stationsToImport.filter(
      (station) => !rekey.heldBackRecordIds.has(station.sourceRecordId),
    );

    let upserted = 0;
    let processed = 0;

    console.time("[EIPA] upsert");

    for (const batch of chunk(stationsToUpsert, UPSERT_BATCH_SIZE)) {
      const results = await Promise.allSettled(
        batch.map(async (station) => {
          if (station.operator && failedOperatorRecordIds.has(station.operator.sourceRecordId)) {
            throw new Error(
              `Operator upsert failed for sourceRecordId ${station.operator.sourceRecordId}`,
            );
          }
          const operatorId = station.operator
            ? operatorIdByRecordId.get(station.operator.sourceRecordId) ?? null
            : null;
          await upsertStation(station, operatorId, importedAt);
          return station;
        }),
      );

      for (const [i, result] of results.entries()) {
        if (result.status === "fulfilled") {
          upserted += 1;
        } else {
          invalid.push({
            sourceRecordId: batch[i].sourceRecordId,
            message:
              result.reason instanceof Error
                ? result.reason.message
                : "Unknown upsert error",
          });
        }
      }

      processed += batch.length;
      if (
        processed === batch.length ||
        processed % PROGRESS_STEP === 0 ||
        processed === stationsToUpsert.length
      ) {
        console.log(`[EIPA] upserting ${processed}/${stationsToUpsert.length}`);
      }
    }

    console.timeEnd("[EIPA] upsert");

    const comparableCount = upserted + rekey.deferredCount;

    let status =
      invalid.length === 0
        ? IngestionStatus.SUCCESS
        : upserted > 0
          ? IngestionStatus.PARTIAL
          : IngestionStatus.FAILED;

    let errorMessage =
      invalid.length > 0
        ? `${invalid.length} station records failed validation or upsert`
        : undefined;

    if (status === IngestionStatus.SUCCESS) {
      try {
        const isRegression = await checkForRecordCountRegression(source.id, comparableCount);
        if (isRegression) {
          status = IngestionStatus.PARTIAL;
          errorMessage = `record count regression: ${upserted} upserted vs recent average`;
        }
      } catch (error) {
        console.warn(
          "[EIPA] record count regression check failed; continuing without it:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    let prune: PruneResult;
    try {
      const skipReason = getPruneSkipReason({
        importLimit,
        status,
        fetchedCount: normalized.length,
        previousFetchedCount,
      });
      if (skipReason) {
        console.warn(`[EIPA] skipping stale station prune: ${skipReason}`);
        prune = { skipped: skipReason };
      } else {
        prune = await pruneStaleStations([
          ...normalized.map((station) => station.sourceRecordId),
          ...rekey.retainedRecordIds,
        ]);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn("[EIPA] stale station prune failed; import result is unaffected:", message);
      prune = { skipped: `prune failed: ${message}` };
    }

    // Calculate province metrics and check for regressions
    let provinceMetrics: ProvinceMetricsSnapshot[] = [];
    const alerts: string[] = [];

    try {
      provinceMetrics = await calculateProvinceMetrics();

      // Check per-capita regressions
      const perCapitaResult = await checkPerCapitaRegressions(source.id, importedAt);
      if (perCapitaResult.detected) {
        for (const regression of perCapitaResult.regressions) {
          const metricLabel = regression.metric === "stationsPer100k" ? "per100k" : "per1000km2";
          alerts.push(
            `Province ${regression.province}: ${regression.metric} dropped ${regression.percentChange.toFixed(1)}%`
          );
          await notifyPerCapitaRegression(
            regression.province,
            Math.abs(regression.percentChange) / 100,
            metricLabel as "per100k" | "per1000km2"
          );
        }
      }

      // Check total station count regression
      const countResult = await checkStationCountRegression(source.id, comparableCount);
      if (countResult.detected) {
        alerts.push(
          `Total stations dropped from ${countResult.previousTotal} to ${countResult.currentTotal} (${countResult.percentChange.toFixed(1)}%)`
        );
        await notifyStationCountRegression(
          Math.abs(countResult.percentChange) / 100,
          countResult.previousTotal,
          countResult.currentTotal
        );
      }
    } catch (error) {
      console.warn(
        "[EIPA] province metrics or regression detection failed; continuing:",
        error instanceof Error ? error.message : error
      );
    }

    await finishIngestionRun({
      runId: run.id,
      status,
      recordsFetched: normalized.length,
      recordsUpserted: upserted,
      recordsFailed: invalid.length,
      metadata: {
        generatedAt: pools.generated,
        importLimit,
        skippedDynamic: true,
        validCount: valid.length,
        invalidSample: invalid.slice(0, 20),
        rekey: rekey.summary,
        provinceMetrics,
        alerts: alerts.length > 0 ? alerts : undefined,
        prune,
      },
      errorMessage,
    });

    if (status !== IngestionStatus.FAILED) {
      try {
        await captureSnapshot();
        await deleteExpiredSnapshots();
      } catch (error) {
        console.warn(
          "[EIPA] daily snapshot capture/cleanup failed; import result is unaffected:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    console.timeEnd("[EIPA] total import");

    return {
      runId: run.id,
      fetched: normalized.length,
      upserted,
      failed: invalid.length,
      status,
      prune,
    };
  } catch (error) {
    console.timeEnd("[EIPA] total import");

    await finishIngestionRun({
      runId: run.id,
      status: IngestionStatus.FAILED,
      recordsFetched: 0,
      recordsUpserted: 0,
      recordsFailed: 0,
      metadata: {
        importLimit,
        skippedDynamic: true,
      },
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });

    throw error;
  }
};
