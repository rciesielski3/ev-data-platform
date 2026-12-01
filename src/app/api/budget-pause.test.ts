import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getCorridorAnalysis } from "@/app/api/corridors/analysis/route";
import { GET as getCorridorExport } from "@/app/api/exports/corridors/route";
import { GET as getOperatorExport } from "@/app/api/exports/operators/route";
import { GET as getProvinceExport } from "@/app/api/exports/provinces/route";
import { GET as getSnapshotByDate } from "@/app/api/snapshots/[date]/route";
import { GET as getSnapshots } from "@/app/api/snapshots/route";
import { DatabaseBudgetPausedError } from "@/lib/budget/database-budget-paused-error";
import * as cachedQueries from "@/lib/db/cached-queries";
import * as snapshotQueries from "@/lib/snapshots/get-snapshots";

vi.mock("@/lib/db/cached-queries", () => ({
  getCorridorStations: vi.fn(),
  getOperatorIntelligenceRows: vi.fn(),
  getProvinceIntelligenceRows: vi.fn(),
}));
vi.mock("@/lib/snapshots/get-snapshots", () => ({
  getSnapshotByDate: vi.fn(),
  getSnapshotsInRange: vi.fn(),
}));
vi.mock("@/lib/budget/budget-level", () => ({
  throwIfBudgetPaused: vi.fn(async () => {
    throw new DatabaseBudgetPausedError();
  }),
}));

const request = new Request("https://evsource.pl/api/x");

describe("API routes while the database budget is paused", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["corridor analysis", () => getCorridorAnalysis()],
    ["corridor export", () => getCorridorExport(request)],
    ["operator export", () => getOperatorExport(request)],
    ["province export", () => getProvinceExport(request)],
    ["snapshots", () => getSnapshots(request)],
    [
      "snapshot by date",
      () =>
        getSnapshotByDate(request, {
          params: Promise.resolve({ date: "2026-12-01" }),
        }),
    ],
  ])("%s answers 503 without querying the database", async (_name, call) => {
    const response = await call();

    expect(response.status).toBe(503);
    expect(cachedQueries.getCorridorStations).not.toHaveBeenCalled();
    expect(cachedQueries.getOperatorIntelligenceRows).not.toHaveBeenCalled();
    expect(cachedQueries.getProvinceIntelligenceRows).not.toHaveBeenCalled();
    expect(snapshotQueries.getSnapshotByDate).not.toHaveBeenCalled();
    expect(snapshotQueries.getSnapshotsInRange).not.toHaveBeenCalled();
  });
});
