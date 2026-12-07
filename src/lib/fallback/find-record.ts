type SnapshotRecord = { id: string; dbId?: string };

type SnapshotIndex = {
  byDbId: Map<string, SnapshotRecord>;
  bySourceId: Map<string, SnapshotRecord>;
};

const indexes = new WeakMap<SnapshotRecord[], SnapshotIndex>();

const getIndex = (records: SnapshotRecord[]) => {
  let index = indexes.get(records);
  if (!index) {
    index = {
      byDbId: new Map(records.flatMap((record) => (record.dbId ? [[record.dbId, record] as const] : []))),
      bySourceId: new Map(records.map((record) => [record.id, record] as const)),
    };
    indexes.set(records, index);
  }
  return index;
};

export const findByDbId = <T extends SnapshotRecord>(records: T[], dbId: string) =>
  getIndex(records).byDbId.get(dbId) as T | undefined;

export const findBySourceId = <T extends SnapshotRecord>(records: T[], sourceId: string) =>
  getIndex(records).bySourceId.get(sourceId) as T | undefined;
