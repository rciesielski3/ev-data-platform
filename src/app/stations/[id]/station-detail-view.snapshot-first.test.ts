import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStationById: vi.fn(),
  findUnique: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("next/navigation", () => ({ notFound: vi.fn(), permanentRedirect: mocks.redirect }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { chargingStation: { findUnique: mocks.findUnique } } }));
vi.mock("@/lib/db/cached-detail-queries", () => ({ getStationById: mocks.getStationById }));
vi.mock("@/lib/fallback/stations-snapshot", () => {
  const base = {
    name: "Test station",
    address: "Testowa 1",
    city: "Warszawa",
    province: "mazowieckie",
    latitude: 52.2,
    longitude: 21,
    externalCode: null,
    sourceUpdatedAt: null,
    acceptedPaymentMethods: [],
    authenticationTypes: [],
    operator: { name: "Op", normalizedName: "op" },
    connectors: [{ connectorType: "ccs2", powerKw: 50, cableAttached: true }],
  };
  const snapshot = {
    generatedAt: "2026-12-07T00:00:00.000Z",
    stations: [
      { ...base, id: "910", dbId: "cfull", rawPayload: { pool: {} } },
      { ...base, id: "911", dbId: "cold" },
      { ...base, id: "912", dbId: "ctwin", rawPayload: { pool: {} } },
    ],
  };
  return { loadFallbackStations: async () => snapshot };
});
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/app/stations/[id]/station-location-map-client", () => ({ default: () => null }));

import { generateStationDetailMetadata, redirectLegacyStationId } from "./station-detail-view";

describe("station detail served from the snapshot first", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStationById.mockResolvedValue(null);
  });

  it("stays indexable with a canonical and does not touch the database", async () => {
    const metadata = await generateStationDetailMetadata("cfull");

    expect(metadata.robots).toBeUndefined();
    expect(String(metadata.alternates?.canonical)).toContain("/stations/cfull");
    expect(mocks.getStationById).not.toHaveBeenCalled();
  });

  it("declares the sibling with the smallest id as canonical and stays indexable", async () => {
    const metadata = await generateStationDetailMetadata("ctwin");

    expect(metadata.robots).toBeUndefined();
    expect(String(metadata.alternates?.canonical)).toContain("/stations/cfull");
    expect(mocks.getStationById).not.toHaveBeenCalled();
  });

  it("uses the database for a record exported without detail fields", async () => {
    await generateStationDetailMetadata("cold");

    expect(mocks.getStationById).toHaveBeenCalledWith("cold");
  });

  it("uses the database for an id created after the snapshot was exported", async () => {
    const freshId = `c${Date.now().toString(36).padStart(8, "0")}abcdefghijklmnop`;
    await generateStationDetailMetadata(freshId);

    expect(mocks.getStationById).toHaveBeenCalledWith(freshId);
  });

  it.each(["cabcdefgh0000000000000000", "910", "not-an-id"])(
    "answers not found for the dead id %s without a database call",
    async (id) => {
      const metadata = await generateStationDetailMetadata(id);

      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(mocks.getStationById).not.toHaveBeenCalled();
      expect(mocks.findUnique).not.toHaveBeenCalled();
    },
  );

  it("returns without a query for a numeric id that is not in the snapshot", async () => {
    await expect(redirectLegacyStationId("424242")).resolves.toBeUndefined();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.getStationById).not.toHaveBeenCalled();
  });

  it("redirects a legacy numeric id to the database id without a query", async () => {
    await expect(redirectLegacyStationId("910")).rejects.toThrow("redirect:/stations/cfull");
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.getStationById).not.toHaveBeenCalled();
  });
});
