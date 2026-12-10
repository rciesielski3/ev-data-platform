import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import { prisma } from "@/lib/db/prisma";
import {
  getLatestSnapshot,
  getSnapshotByDate,
  getSnapshotsInRange,
} from "@/lib/snapshots/get-snapshots";

vi.mock("@/lib/db/prisma");
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> =>
      JSON.parse(JSON.stringify(await fn(...args))) as R,
}));

const mockPrisma = prisma as unknown as {
  dailySnapshot: { findMany: Mock; findUnique: Mock; findFirst: Mock };
};

const row = {
  id: "s1",
  snapshotDate: new Date("2026-12-07T00:00:00.000Z"),
  capturedAt: new Date("2026-12-07T05:10:00.000Z"),
  totalStationCount: 7332,
};

describe("cached snapshot getters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.dailySnapshot = {
      findMany: vi.fn().mockResolvedValue([row]),
      findUnique: vi.fn().mockResolvedValue(row),
      findFirst: vi.fn().mockResolvedValue(row),
    };
  });

  it("returns real Date fields after the cache round-trip", async () => {
    const [inRange] = await getSnapshotsInRange({ from: new Date("2026-12-01T00:00:00.000Z"), to: null });
    const byDate = await getSnapshotByDate(new Date("2026-12-07T00:00:00.000Z"));
    const latest = await getLatestSnapshot();

    for (const snapshot of [inRange, byDate, latest]) {
      expect(snapshot?.snapshotDate).toBeInstanceOf(Date);
      expect(snapshot?.capturedAt).toBeInstanceOf(Date);
      expect(snapshot?.snapshotDate.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    }
  });

  it("keeps a missing snapshot as null", async () => {
    mockPrisma.dailySnapshot.findUnique = vi.fn().mockResolvedValue(null);
    mockPrisma.dailySnapshot.findFirst = vi.fn().mockResolvedValue(null);

    expect(await getSnapshotByDate(new Date("2026-12-07T00:00:00.000Z"))).toBeNull();
    expect(await getLatestSnapshot()).toBeNull();
  });
});
