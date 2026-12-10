import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  update: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  fetchStations: vi.fn(),
  fetchPoints: vi.fn(),
  finishRun: vi.fn(),
  previousRun: vi.fn(),
  countRegression: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    chargingStation: {
      findMany: mocks.findMany,
      update: mocks.update,
      upsert: mocks.upsert,
      deleteMany: mocks.deleteMany,
      groupBy: vi.fn(async () => []),
    },
    chargingConnector: { deleteMany: vi.fn(), createMany: vi.fn() },
    chargingOperator: {
      count: vi.fn(async () => 0),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    ingestionRun: { findFirst: mocks.previousRun },
  },
}));
vi.mock("@/lib/sources/eipa/fetch", () => ({
  fetchEipaPools: async () => ({ data: [], generated: "now" }),
  fetchEipaStations: mocks.fetchStations,
  fetchEipaPoints: mocks.fetchPoints,
  fetchEipaOperators: async () => ({ data: [], generated: "now" }),
  fetchEipaDictionary: async () => ({
    station_payment_method: [],
    station_authentication_method: [],
  }),
}));
vi.mock("@/lib/sources/ingestion", () => ({
  ensureDataSource: async () => ({ id: "source" }),
  startIngestionRun: async () => ({ id: "run" }),
  finishIngestionRun: mocks.finishRun,
  checkForRecordCountRegression: async () => false,
}));
vi.mock("@/lib/snapshots/capture-snapshot", () => ({ captureSnapshot: vi.fn() }));
vi.mock("@/lib/snapshots/delete-expired-snapshots", () => ({
  deleteExpiredSnapshots: vi.fn(),
}));
vi.mock("@/lib/monitoring/regression-detection", () => ({
  checkPerCapitaRegressions: async () => ({ detected: false }),
  checkStationCountRegression: mocks.countRegression,
}));
vi.mock("@/lib/slack/notify", () => ({
  notifyPerCapitaRegression: vi.fn(),
  notifyStationCountRegression: vi.fn(),
}));

import { runEipaImport } from "@/lib/sources/eipa/importer";

const ids = Array.from({ length: 1000 }, (_, i) => i + 1);

const existing = [
  {
    id: "cuid-1",
    sourceRecordId: "9001",
    externalCode: "PL-1",
    isManualOverride: false,
    latitude: 52,
    longitude: 21,
  },
];

const stationData = (firstLatitude = 52) => ({
  data: ids.map((id) => ({
    id,
    type: "E",
    pool_id: 1,
    latitude: id === 1 ? firstLatitude : 52,
    longitude: 21,
  })),
  generated: "now",
});

const upsertedIds = () =>
  mocks.upsert.mock.calls.map(
    ([args]) => args.where.sourceName_sourceRecordId.sourceRecordId,
  );

const prunedIds = () =>
  mocks.deleteMany.mock.calls.flatMap(([args]) => args.where.id.in);

describe("runEipaImport re-keying", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const method of ["log", "warn", "time", "timeEnd"] as const) {
      vi.spyOn(console, method).mockImplementation(() => {});
    }
    mocks.fetchStations.mockResolvedValue(stationData());
    mocks.fetchPoints.mockResolvedValue({
      data: ids.map((id) => ({
        id,
        station_id: id,
        code: `PL-${id}`,
        connectors: [],
        charging_solutions: [],
      })),
      generated: "now",
    });
    mocks.findMany.mockResolvedValue(existing);
    mocks.upsert.mockResolvedValue({ id: "saved" });
    mocks.deleteMany.mockResolvedValue({ count: 0 });
    mocks.previousRun.mockResolvedValue(null);
    mocks.countRegression.mockResolvedValue({ detected: false });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("moves the row to the new id before upserting", async () => {
    await runEipaImport();

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "cuid-1" },
      data: { sourceRecordId: "1" },
    });
    expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.upsert.mock.invocationCallOrder[0],
    );
    expect(upsertedIds()).toContain("1");
  });

  it("re-keys under an import limit", async () => {
    vi.stubEnv("EIPA_IMPORT_LIMIT", "5");

    await runEipaImport();

    expect(mocks.update).toHaveBeenCalledOnce();
  });

  it("holds the station back and keeps the old row when re-keying fails", async () => {
    mocks.update.mockRejectedValue(new Error("connection reset"));
    mocks.findMany.mockResolvedValueOnce(existing).mockResolvedValue([
      { id: "cuid-1", sourceRecordId: "9001" },
    ]);

    const result = await runEipaImport();

    expect(upsertedIds()).not.toContain("1");
    expect(upsertedIds()).toHaveLength(999);
    expect(prunedIds()).toEqual([]);
    expect(result.failed).toBe(1);
  });

  it("changes nothing for re-keyable stations in a dry run", async () => {
    vi.stubEnv("EIPA_PRUNE_DRY_RUN", "1");

    const result = await runEipaImport();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(upsertedIds()).not.toContain("1");
    expect(result.failed).toBe(0);
    expect(mocks.countRegression).toHaveBeenCalledWith("source", 1000);
    expect(result.prune).toMatchObject({ stations: 0 });
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining("would re-key 1 "),
    );
  });

  it("holds reassigned stations back when the export looks truncated", async () => {
    mocks.previousRun.mockResolvedValue({ recordsFetched: 5000 });

    await runEipaImport();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(upsertedIds()).not.toContain("1");
    expect(upsertedIds()).toHaveLength(999);
    expect(prunedIds()).toEqual([]);
    expect(mocks.countRegression).toHaveBeenCalledWith("source", 1000);
  });

  it("fails the run before any station write when the lookup fails", async () => {
    mocks.findMany.mockRejectedValue(new Error("timeout"));

    await expect(runEipaImport()).rejects.toThrow("timeout");

    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
    expect(mocks.finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: "FAILED" }),
    );
  });

  it("keeps the old row of a reassigned station that fails validation", async () => {
    mocks.fetchStations.mockResolvedValue(stationData(0));

    await runEipaImport();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(upsertedIds()).not.toContain("1");
    expect(prunedIds()).toEqual([]);
  });

  it("does not hand a row to a charger far away", async () => {
    mocks.fetchStations.mockResolvedValue(stationData(50));

    await runEipaImport();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(upsertedIds()).toContain("1");
    expect(prunedIds()).toEqual(["cuid-1"]);
  });
});
