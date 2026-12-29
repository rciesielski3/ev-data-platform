import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/stations/nearby-index/route";
import { DatabaseBudgetPausedError } from "@/lib/budget/database-budget-paused-error";

const mocks = vi.hoisted(() => ({ throwIfBudgetPaused: vi.fn(), findMany: vi.fn() }));

vi.mock("next/cache", () => ({ unstable_cache: (load: unknown) => load }));
vi.mock("@/lib/budget/budget-level", () => ({ throwIfBudgetPaused: mocks.throwIfBudgetPaused }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { chargingStation: { findMany: mocks.findMany } } }));
vi.mock("@/lib/fallback/stations-snapshot", () => ({
  loadFallbackStations: async () => ({
    generatedAt: "2026-12-13T00:00:00.000Z",
    stations: [
      {
        id: "910",
        dbId: "db-910",
        name: "Snapshot station",
        externalCode: null,
        latitude: 50,
        longitude: 20,
        operator: null,
        connectors: [{ connectorType: "Type 2", powerKw: 22 }],
        province: "małopolskie",
        city: "Kraków",
        acceptedPaymentMethods: [],
      },
    ],
  }),
}));

const row = {
  id: "db-1",
  name: "Live station",
  externalCode: null,
  latitude: 52,
  longitude: 21,
  operator: null,
  connectors: [{ connectorType: "CCS2", powerKw: 150 }],
  province: "mazowieckie",
  acceptedPaymentMethods: ["PAYMENT_CARD"],
};

describe("GET /api/stations/nearby-index", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("returns the database stations and lets the CDN cache them", async () => {
    mocks.findMany.mockResolvedValueOnce([row]);

    const response = await GET();

    expect((await response.json()).stations).toEqual([
      expect.objectContaining({ id: "db-1", connectors: [["CCS2", 150]] }),
    ]);
    expect(response.headers.get("Cache-Control")).toContain("s-maxage=3600");
  });

  it("serves the snapshot without touching the database when the budget is paused", async () => {
    mocks.throwIfBudgetPaused.mockRejectedValueOnce(new DatabaseBudgetPausedError());

    const response = await GET();

    expect((await response.json()).stations).toEqual([
      expect.objectContaining({ id: "db-910", name: "Snapshot station" }),
    ]);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(response.headers.get("Cache-Control")).toContain("s-maxage=300");
  });

  it("serves the snapshot when the database is unreachable", async () => {
    mocks.findMany.mockRejectedValueOnce(Object.assign(new Error("down"), { code: "P1001" }));

    const response = await GET();

    expect((await response.json()).stations).toHaveLength(1);
  });

  it("serves the snapshot instead of an empty database result", async () => {
    mocks.findMany.mockResolvedValueOnce([]);

    const response = await GET();

    expect((await response.json()).stations).toHaveLength(1);
  });

  it("does not hide other database errors", async () => {
    mocks.findMany.mockRejectedValueOnce(new Error("bug"));

    await expect(GET()).rejects.toThrow("bug");
  });
});
