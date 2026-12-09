import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Mock } from "vitest";

import { prisma } from "@/lib/db/prisma";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";
import {
  getProvinceIntelligenceRows,
  getOperatorIntelligenceRows,
  getCorridorStations,
  getOperatorPages,
} from "@/lib/db/cached-queries";

vi.mock("@/lib/db/prisma");
vi.mock("next/cache", () => ({ unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn }));

const mockPrisma = prisma as unknown as {
  chargingStation: {
    findMany: Mock;
  };
};

describe("cached-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProvinceIntelligenceRows", () => {
    it("queries charging stations with required fields for province aggregation", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getProvinceIntelligenceRows();

      expect(mockPrisma.chargingStation.findMany).toHaveBeenCalledWith({
        select: {
          province: true,
          operator: {
            select: {
              name: true,
              normalizedName: true,
            },
          },
          connectors: {
            select: {
              powerKw: true,
              connectorType: true,
            },
          },
        },
        orderBy: [{ province: "asc" }, { city: "asc" }, { name: "asc" }],
      });
    });

    it("returns province intelligence rows transformed from station data", async () => {
      const mockStations = [
        {
          province: "Mazovia",
          operator: { name: "Operator A", normalizedName: "operator-a" },
          connectors: [{ powerKw: 22 }, { powerKw: 50 }],
        },
      ];

      mockPrisma.chargingStation.findMany = vi
        .fn()
        .mockResolvedValue(mockStations);

      const result = await getProvinceIntelligenceRows();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it("handles empty station results", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      const result = await getProvinceIntelligenceRows();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it("sorts results by province, city, and station name", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getProvinceIntelligenceRows();

      const callArgs = mockPrisma.chargingStation.findMany.mock.calls[0][0];
      expect(callArgs.orderBy).toEqual([
        { province: "asc" },
        { city: "asc" },
        { name: "asc" },
      ]);
    });
  });

  describe("getOperatorIntelligenceRows", () => {
    it("queries charging stations with required fields for operator aggregation", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getOperatorIntelligenceRows();

      expect(mockPrisma.chargingStation.findMany).toHaveBeenCalledWith({
        select: {
          id: true,
          name: true,
          province: true,
          operator: {
            select: {
              name: true,
              normalizedName: true,
            },
          },
          connectors: {
            select: {
              id: true,
              powerKw: true,
              connectorType: true,
            },
          },
        },
        orderBy: [{ city: "asc" }, { name: "asc" }, { updatedAt: "desc" }],
      });
    });

    it("returns operator intelligence rows transformed from station data", async () => {
      const mockStations = [
        {
          id: "station-1",
          name: "Station A",
          province: "Mazovia",
          operator: { name: "Operator A", normalizedName: "operator-a" },
          connectors: [
            { id: "conn-1", powerKw: 22 },
            { id: "conn-2", powerKw: 50 },
          ],
        },
      ];

      mockPrisma.chargingStation.findMany = vi
        .fn()
        .mockResolvedValue(mockStations);

      const result = await getOperatorIntelligenceRows();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it("includes station id and connector id fields", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getOperatorIntelligenceRows();

      const callArgs = mockPrisma.chargingStation.findMany.mock.calls[0][0];
      expect(callArgs.select.id).toBe(true);
      expect(callArgs.select.connectors.select.id).toBe(true);
    });

    it("sorts by city, station name, then updated date descending", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getOperatorIntelligenceRows();

      const callArgs = mockPrisma.chargingStation.findMany.mock.calls[0][0];
      expect(callArgs.orderBy).toEqual([
        { city: "asc" },
        { name: "asc" },
        { updatedAt: "desc" },
      ]);
    });

    it("handles empty station results", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      const result = await getOperatorIntelligenceRows();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe("getOperatorPages", () => {
    it("selects only the columns the operator pages render", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);

      await getOperatorPages();

      expect(mockPrisma.chargingStation.findMany).toHaveBeenCalledWith({
        select: {
          id: true,
          name: true,
          city: true,
          province: true,
          operator: { select: { name: true, normalizedName: true } },
          connectors: { select: { connectorType: true, powerKw: true } },
        },
        orderBy: { id: "asc" },
      });
    });

    it("builds operator pages from the station rows", async () => {
      mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue(
        Array.from({ length: 10 }, (_, index) => ({
          id: `station-${index}`,
          name: null,
          city: "Warszawa",
          province: "mazowieckie",
          operator: { name: "ORLEN S.A.", normalizedName: "eipa-operator-44" },
          connectors: [{ connectorType: "ccs2", powerKw: 150 }],
        })),
      );

      const result = await getOperatorPages();

      expect(result).toMatchObject([
        { slug: "orlen", stationCount: 10, maxPowerKw: 150, dcConnectorCount: 10 },
      ]);
    });
  });

  describe("getCorridorStations", () => {
    it("reads station coordinates and connector power from the snapshot without a database query", async () => {
      mockPrisma.chargingStation.findMany = vi.fn();

      const result = await getCorridorStations();

      expect(mockPrisma.chargingStation.findMany).not.toHaveBeenCalled();
      expect(result).toHaveLength((await loadFallbackStations()).stations.length);
      expect(Object.keys(result[0]).sort()).toEqual(["connectors", "latitude", "longitude"]);
      expect(Object.keys(result[0].connectors[0]).sort()).toEqual(["connectorType", "powerKw"]);
    });
  });
});
