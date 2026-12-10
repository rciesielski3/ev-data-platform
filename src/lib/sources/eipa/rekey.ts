const MAX_REKEY_DISTANCE_M = 500;
const METERS_PER_DEGREE = 111_320;

type ExportStation = {
  sourceRecordId: string;
  externalCode: string | null;
  latitude: number;
  longitude: number;
};

type ExistingStation = ExportStation & {
  id: string;
  isManualOverride: boolean;
};

export type StationRekey = {
  id: string;
  fromSourceRecordId: string;
  toSourceRecordId: string;
  isNearby: boolean;
};

const distanceMeters = (a: ExportStation, b: ExportStation) => {
  const meanLatitude = (((a.latitude + b.latitude) / 2) * Math.PI) / 180;
  return (
    Math.hypot(
      a.latitude - b.latitude,
      (a.longitude - b.longitude) * Math.cos(meanLatitude),
    ) * METERS_PER_DEGREE
  );
};

const groupByCode = <T extends ExportStation>(stations: T[]) => {
  const groups = new Map<string | null, T[]>();
  for (const station of stations) {
    const group = groups.get(station.externalCode);
    if (group) {
      group.push(station);
    } else {
      groups.set(station.externalCode, [station]);
    }
  }
  return groups;
};

export const getStationRekeys = ({
  existing,
  exportStations,
}: {
  existing: ExistingStation[];
  exportStations: ExportStation[];
}): StationRekey[] => {
  const knownIds = new Set(existing.map((station) => station.sourceRecordId));
  const exportIds = new Set(
    exportStations.map((station) => station.sourceRecordId),
  );
  const exportByCode = groupByCode(exportStations);
  const staleByCode = groupByCode(
    existing.filter((station) => !exportIds.has(station.sourceRecordId)),
  );

  return exportStations.flatMap((incoming) => {
    const { sourceRecordId, externalCode } = incoming;
    if (
      !externalCode?.trim() ||
      externalCode === sourceRecordId ||
      knownIds.has(sourceRecordId) ||
      exportByCode.get(externalCode)?.length !== 1
    ) {
      return [];
    }

    const candidates = staleByCode.get(externalCode);
    if (candidates?.length !== 1 || candidates[0].isManualOverride) {
      return [];
    }

    return [
      {
        id: candidates[0].id,
        fromSourceRecordId: candidates[0].sourceRecordId,
        toSourceRecordId: sourceRecordId,
        isNearby:
          distanceMeters(candidates[0], incoming) <= MAX_REKEY_DISTANCE_M,
      },
    ];
  });
};
