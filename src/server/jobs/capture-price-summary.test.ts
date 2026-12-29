import { beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "../../lib/db/prisma";
import {
  fetchEipaDynamic,
  fetchEipaPoints,
  fetchEipaPools,
  fetchEipaStations,
} from "../../lib/sources/eipa/fetch";
import type {
  EipaDynamicPoint,
  EipaPoint,
  EipaPool,
  EipaStation,
} from "../../lib/sources/eipa/types";
import { capturePriceSummary } from "./capture-price-summary";

vi.mock("../../lib/sources/eipa/fetch", () => ({
  fetchEipaDynamic: vi.fn(),
  fetchEipaPoints: vi.fn(),
  fetchEipaStations: vi.fn(),
  fetchEipaPools: vi.fn(),
}));
vi.mock("../../lib/db/prisma", () => ({
  prisma: { dailyPriceSummary: { upsert: vi.fn() } },
}));

const NOW = new Date("2026-12-29T02:13:00.000Z");
const DAY = new Date("2026-12-29T00:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;
const TS = "2026-12-01T10:00:00+01:00";

type Exports = {
  dynamic: EipaDynamicPoint[];
  points: EipaPoint[];
  stations: EipaStation[];
  pools: EipaPool[];
};

type Name = keyof Exports;

const range = <T>(length: number, build: (index: number) => T) =>
  Array.from({ length }, (_, index) => build(index));

const fullExports = (): Exports => ({
  dynamic: range(12000, (i) => ({
    point_id: i,
    code: `P${i}`,
    prices: [{ literal: "", price: "2.40", unit: "kWh", ts: TS }],
  })),
  points: range(12000, (i) => ({
    id: i,
    station_id: i % 6000,
    code: `P${i}`,
    connectors: [
      { interfaces: [29], cable_attached: true, power: 50, ts: TS },
    ],
    charging_solutions: [],
    ts: TS,
  })),
  stations: range(6000, (i) => ({
    id: i,
    pool_id: i % 4800,
    latitude: 52,
    longitude: 21,
    type: "E",
    location: { province: "mazowieckie", city: "", community: "", district: "" },
    ts: TS,
  })),
  pools: range(4800, (i) => ({
    id: i,
    operator_id: i % 20,
    code: `B${i}`,
    name: `Pool ${i}`,
    latitude: 52,
    longitude: 21,
    charging: true,
    ts: TS,
  })),
});

const generatedHoursAgo = (hours: number) =>
  new Date(NOW.getTime() - hours * HOUR_MS).toISOString();

const givenExports = (
  exports: Exports,
  generated: Partial<Record<Name, string>> = {},
) => {
  const envelope = <N extends Name>(name: N) => ({
    data: exports[name],
    generated: generated[name] ?? generatedHoursAgo(1),
  });

  vi.mocked(fetchEipaDynamic).mockResolvedValue(envelope("dynamic") as never);
  vi.mocked(fetchEipaPoints).mockResolvedValue(envelope("points") as never);
  vi.mocked(fetchEipaStations).mockResolvedValue(envelope("stations") as never);
  vi.mocked(fetchEipaPools).mockResolvedValue(envelope("pools") as never);
};

const expectSkipped = async (reason: string) => {
  const result = await capturePriceSummary(NOW);

  expect(result).toMatchObject({
    date: "2026-12-29",
    status: "skipped",
    reason: expect.stringContaining(reason),
  });
  expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();

  return result;
};

describe("capturePriceSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("upserts today's row from complete exports", async () => {
    givenExports(fullExports());

    const result = await capturePriceSummary(NOW);

    expect(result).toMatchObject({ date: "2026-12-29", status: "captured" });
    expect(prisma.dailyPriceSummary.upsert).toHaveBeenCalledTimes(1);
    const [args] = vi.mocked(prisma.dailyPriceSummary.upsert).mock.calls[0];
    expect(args).toMatchObject({
      where: { date: DAY },
      update: { capturedAt: NOW },
      create: { date: DAY, capturedAt: NOW },
      select: { id: true },
    });
    expect(args.create.summary).toEqual(args.update.summary);
    expect(args.create.summary).toHaveProperty("last90Days.overall.points");
    expect(args.create.summary).toMatchObject({
      overall: { points: 12000, median: 2.4 },
    });
  });

  it.each([
    ["dynamic", 11999],
    ["points", 11999],
    ["stations", 5999],
    ["pools", 4799],
  ] as const)("skips a partial %s export", async (name, length) => {
    const exports = fullExports();
    exports[name].length = length;
    givenExports(exports);

    const result = await expectSkipped(`too few ${name}`);

    expect(result).toMatchObject({ counts: { [name]: length } });
  });

  it("skips when dynamic and point counts differ by more than 10%", async () => {
    const exports = fullExports();
    exports.points.push(
      ...range(1500, (i) => ({ ...exports.points[0], id: 12000 + i })),
    );
    givenExports(exports);

    await expectSkipped("dynamic and points counts differ");
  });

  it("skips when under 95% of priced points resolve to a station and pool", async () => {
    const exports = fullExports();
    exports.stations.slice(0, 400).forEach((station) => {
      station.pool_id = -1;
    });
    givenExports(exports);

    const result = await expectSkipped("unresolved");

    expect(result).toMatchObject({
      counts: { priced: 12000, resolved: 11200 },
    });
  });

  it("skips below 8000 priced points and keeps the old row", async () => {
    const exports = fullExports();
    exports.dynamic.slice(7999).forEach((entry) => {
      entry.prices = [];
    });
    givenExports(exports);

    await expectSkipped("too few priced points");
  });

  it("captures at exactly 8000 priced points", async () => {
    const exports = fullExports();
    exports.dynamic.slice(8000).forEach((entry) => {
      entry.prices = [];
    });
    givenExports(exports);

    expect((await capturePriceSummary(NOW)).status).toBe("captured");
  });

  it("skips when no province has figures", async () => {
    const exports = fullExports();
    exports.stations.forEach((station) => {
      delete station.location;
    });
    givenExports(exports);

    await expectSkipped("no province figures");
  });

  it("skips when no operator has figures", async () => {
    const exports = fullExports();
    exports.pools.forEach((pool) => {
      pool.operator_id = pool.id;
    });
    givenExports(exports);

    await expectSkipped("no operator figures");
  });

  it.each(["dynamic", "points", "stations", "pools"] as const)(
    "skips a %s export generated more than 48 hours ago",
    async (name) => {
      givenExports(fullExports(), { [name]: generatedHoursAgo(49) });

      await expectSkipped(`stale ${name}`);
    },
  );

  it("skips an export without a readable generated timestamp", async () => {
    givenExports(fullExports(), { dynamic: "" });

    await expectSkipped("stale dynamic");
  });

  it("accepts an export generated 47 hours ago", async () => {
    givenExports(fullExports(), { dynamic: generatedHoursAgo(47) });

    expect((await capturePriceSummary(NOW)).status).toBe("captured");
  });

  it("propagates a fetch error without writing", async () => {
    givenExports(fullExports());
    vi.mocked(fetchEipaPools).mockRejectedValue(new Error("HTTP 503"));

    await expect(capturePriceSummary(NOW)).rejects.toThrow("HTTP 503");

    expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();
  });
});
