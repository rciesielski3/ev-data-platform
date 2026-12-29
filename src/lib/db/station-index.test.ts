import { beforeEach, describe, expect, it, vi } from "vitest";

import { packStations, toNearbyStation } from "@/features/charging/nearby-stations";
import snapshot from "@/data/fallback/stations.json";
import { getStationIndex } from "@/lib/db/station-index";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), loadFallbackStations: vi.fn() }));

vi.mock("next/cache", () => ({ unstable_cache: (load: unknown) => load }));
vi.mock("@/lib/budget/budget-level", () => ({ throwIfBudgetPaused: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { chargingStation: { findMany: mocks.findMany } } }));
vi.mock("@/lib/fallback/stations-snapshot", () => ({ loadFallbackStations: mocks.loadFallbackStations }));

const record = (id: string, province: string | null) => ({
  id,
  name: id,
  externalCode: null,
  latitude: 52,
  longitude: 21,
  province,
  city: "Miasto",
  operator: { name: "Orlen", normalizedName: "orlen" },
  acceptedPaymentMethods: ["ONLINE_PAYMENT"],
  connectors: [{ connectorType: "CCS2", powerKw: 150 }],
});

describe("getStationIndex", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("asks the database for stations ordered by province", async () => {
    mocks.findMany.mockResolvedValueOnce([record("a", "mazowieckie")]);

    await getStationIndex();

    expect(mocks.findMany.mock.calls[0][0].orderBy[0]).toEqual({ province: "asc" });
  });

  it("orders snapshot stations like the database, with no province last", async () => {
    mocks.findMany.mockResolvedValueOnce([]);
    mocks.loadFallbackStations.mockResolvedValueOnce({
      stations: [record("none", null), record("s", "śląskie"), record("d", "dolnośląskie")],
    });

    const { stations } = await getStationIndex();

    expect(stations.map((station) => station.id)).toEqual(["d", "s", "none"]);
  });

  it("gives the same station from the database and from the snapshot", async () => {
    mocks.findMany.mockResolvedValueOnce([record("a", "mazowieckie")]).mockResolvedValueOnce([]);
    mocks.loadFallbackStations.mockResolvedValueOnce({ stations: [record("a", "mazowieckie")] });

    const fromDatabase = await getStationIndex();
    const fromSnapshot = await getStationIndex();

    expect(fromSnapshot.isFallback).toBe(true);
    expect(fromSnapshot.stations).toEqual(fromDatabase.stations);
  });
});

describe("station index cache entry", () => {
  it("stays well under the 2 MB unstable_cache limit for the real station set", () => {
    const packed = packStations(
      snapshot.stations.map((station) => toNearbyStation({ ...station, id: station.dbId ?? station.id })),
    );
    const entry = JSON.stringify({ kind: "FETCH", data: { body: JSON.stringify(packed) } });

    expect(snapshot.stations.length).toBeGreaterThan(7000);
    expect(Buffer.byteLength(entry)).toBeLessThan(1_600_000);
  });
});
