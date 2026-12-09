import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import { prisma } from "@/lib/db/prisma";
import { CORRIDOR_DEFINITIONS } from "@/features/corridors/corridor-definitions";
import { GET } from "@/app/api/corridors/analysis/route";
import * as snapshotModule from "@/lib/fallback/stations-snapshot";

vi.mock("@/lib/db/prisma");

const mockPrisma = prisma as unknown as {
  chargingStation: { findMany: Mock };
};

describe("GET /api/corridors/analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.chargingStation.findMany = vi.fn().mockResolvedValue([]);
  });

  it("returns an analysis entry for every defined corridor", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.corridors).toHaveLength(CORRIDOR_DEFINITIONS.length);
    expect(body.corridors[0]).toHaveProperty("segments");
    expect(body.corridors[0]).toHaveProperty("complianceScore");
  });

  it("analyses the bundled snapshot without querying the database", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(mockPrisma.chargingStation.findMany).not.toHaveBeenCalled();
  });

  it("returns 503 when the snapshot cannot be loaded", async () => {
    vi.spyOn(snapshotModule, "loadFallbackStations").mockRejectedValueOnce(new Error("missing"));

    const response = await GET();

    expect(response.status).toBe(503);
  });
});
