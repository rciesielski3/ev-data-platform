import { describe, expect, it } from "vitest";
import type {
  EipaDynamicPoint,
  EipaPoint,
  EipaPool,
  EipaStation,
} from "@/lib/sources/eipa/types";
import { buildPriceSummary } from "./price-summary";

const NOW = new Date("2026-12-29T12:00:00+01:00");
const TS = "2026-12-01T10:00:00+01:00";
const CCS2 = 29;
const TYPE2 = 10;

type Price = NonNullable<EipaDynamicPoint["prices"]>[number];

const price = (value: string, ts = TS, unit = "kWh"): Price => ({
  literal: "PL*TEST",
  price: value,
  unit,
  ts,
});

type Spec = {
  prices?: Price[];
  power?: number;
  interfaceId?: number;
  operatorId?: number;
  stationType?: string;
  province?: string;
  extraInterfaceId?: number;
};

const summarize = (specs: Spec[], maxAgeDays?: number) => {
  const dynamic: EipaDynamicPoint[] = [];
  const points: EipaPoint[] = [];
  const stations: EipaStation[] = [];
  const pools: EipaPool[] = [];

  specs.forEach((spec, index) => {
    const id = index + 1;
    dynamic.push({
      point_id: id,
      code: `P${id}`,
      prices: spec.prices ?? [price("2.00")],
    });
    points.push({
      id,
      station_id: id,
      code: `P${id}`,
      connectors: [
        {
          interfaces: [spec.interfaceId ?? CCS2],
          cable_attached: true,
          power: spec.power ?? 50,
          ts: TS,
        },
        ...(spec.extraInterfaceId
          ? [
              {
                interfaces: [spec.extraInterfaceId],
                cable_attached: true,
                power: spec.power ?? 50,
                ts: TS,
              },
            ]
          : []),
      ],
      charging_solutions: [{ mode: 4, power: 999 }],
      ts: TS,
    });
    stations.push({
      id,
      pool_id: id,
      latitude: 52,
      longitude: 21,
      type: spec.stationType ?? "E",
      location: spec.province
        ? {
            province: spec.province,
            city: "",
            community: "",
            district: "",
          }
        : undefined,
      ts: TS,
    });
    pools.push({
      id,
      operator_id: spec.operatorId ?? 1,
      code: `POOL${id}`,
      name: `Pool ${id}`,
      latitude: 52,
      longitude: 21,
      charging: true,
      ts: TS,
    });
  });

  return buildPriceSummary({
    dynamic,
    points,
    stations,
    pools,
    now: NOW,
    maxAgeDays,
  });
};

describe("buildPriceSummary", () => {
  it("uses the newest entry, not the history", () => {
    const summary = summarize([
      {
        prices: [
          price("3.00", "2026-10-25T02:30:00+02:00"),
          price("2.00", "2026-10-25T02:10:00+01:00"),
          price("4.00", "2026-01-10T10:00:00+01:00"),
        ],
      },
    ]);

    expect(summary.overall).toEqual({
      points: 1,
      median: 2,
      p10: 2,
      p90: 2,
    });
  });

  it("takes the median of entries with the same timestamp", () => {
    const summary = summarize([
      { prices: [price("1.00"), price("2.00"), price("5.00")] },
    ]);

    expect(summary.overall?.median).toBe(2);
  });

  it("interpolates the median and percentiles across points", () => {
    const summary = summarize(
      ["1.00", "2.00", "3.00", "4.00"].map((value) => ({
        prices: [price(value)],
      })),
    );

    expect(summary.overall).toEqual({
      points: 4,
      median: 2.5,
      p10: 1.3,
      p90: 3.7,
    });
  });

  it("ignores m3, kg, min and missing units", () => {
    const missingUnit = {
      ...price("3.00"),
      unit: undefined,
    } as unknown as Price;
    const newer = "2026-12-20T10:00:00+01:00";
    const summary = summarize([
      {
        prices: [
          price("2.00"),
          price("5.00", newer, "m3"),
          price("5.00", newer, "kg"),
          price("0.50", newer, "min"),
          missingUnit,
        ],
      },
      { prices: [price("4.00", TS, "min")] },
    ]);

    expect(summary.overall).toMatchObject({ points: 1, median: 2 });
    expect(summary.droppedPoints.noKwhPrice).toBe(1);
  });

  it("drops zero, empty and out-of-range prices and counts them", () => {
    const missingPrice = {
      ...price("2.00"),
      price: undefined,
    } as unknown as Price;
    const summary = summarize([
      { prices: [price("0.00")] },
      { prices: [price("")] },
      { prices: [price("abc")] },
      { prices: [missingPrice] },
      { prices: [price("0.49")] },
      { prices: [price("6.01")] },
      { prices: [price("0.00"), price("2.00", "2026-11-01T10:00:00+01:00")] },
      { prices: [price("0.50")] },
      { prices: [price("6.00")] },
      { prices: [price("0.00"), price("2.00")] },
    ]);

    expect(summary.overall).toMatchObject({ points: 3, median: 2 });
    expect(summary.droppedPoints).toEqual({
      noKwhPrice: 0,
      implausible: 7,
      stale: 0,
    });
  });

  it("drops prices older than 365 days", () => {
    const summary = summarize([
      { prices: [price("2.00", "2025-12-29T11:59:00+01:00")] },
      { prices: [price("3.00", "2025-12-29T12:00:00+01:00")] },
    ]);

    expect(summary.overall).toMatchObject({ points: 1, median: 3 });
    expect(summary.droppedPoints.stale).toBe(1);
  });

  it("applies a shorter age limit to both kWh and per-minute prices", () => {
    const old = "2026-08-01T10:00:00+02:00";
    const specs = [
      { prices: [price("2.00"), price("0.40", old, "min")] },
      { prices: [price("3.00", old)] },
    ];

    const recent = summarize(specs, 90);

    expect(recent.overall).toMatchObject({ points: 1, median: 2 });
    expect(recent.droppedPoints.stale).toBe(1);
    expect(recent.perMinute).toBeNull();
    expect(summarize(specs).overall?.points).toBe(2);
  });

  it("classifies 22 kW as ac, 23 as dc, 150 as hpc", () => {
    const summary = summarize([
      { power: 22, interfaceId: TYPE2, prices: [price("1.00")] },
      { power: 23, prices: [price("2.00")] },
      { power: 150, prices: [price("3.00")] },
    ]);

    expect(summary.byPowerClass.ac?.median).toBe(1);
    expect(summary.byPowerClass.dc?.median).toBe(2);
    expect(summary.byPowerClass.hpc?.median).toBe(3);
  });

  it("keeps points with implausible connector power out of the classes", () => {
    const summary = summarize([{ power: 150, interfaceId: TYPE2 }]);

    expect(summary.overall?.points).toBe(1);
    expect(summary.byPowerClass).toEqual({ ac: null, dc: null, hpc: null });
    expect(summary.byOperator).toEqual({});
    expect(summary.unclassifiedPoints).toBe(1);
  });

  it("classes points with only AC connectors as ac whatever the power", () => {
    const summary = summarize([
      { power: 43, interfaceId: TYPE2, prices: [price("1.00")] },
    ]);

    expect(summary.byPowerClass.ac?.median).toBe(1);
    expect(summary.byPowerClass.dc).toBeNull();
    expect(summary.unclassifiedPoints).toBe(0);
  });

  it("does not treat unmapped connectors as ac", () => {
    const summary = summarize([{ power: 50, interfaceId: 30 }]);

    expect(summary.byPowerClass.ac).toBeNull();
    expect(summary.byPowerClass.dc?.points).toBe(1);
  });

  it("classes mixed AC and DC connectors by power", () => {
    const summary = summarize([
      { power: 43, interfaceId: TYPE2, extraInterfaceId: CCS2 },
    ]);

    expect(summary.byPowerClass.ac).toBeNull();
    expect(summary.byPowerClass.dc?.points).toBe(1);
  });

  it("groups by province and power class with at least 5 points", () => {
    const summary = summarize([
      ...Array.from({ length: 5 }, () => ({ province: "mazowieckie" })),
      ...Array.from({ length: 4 }, () => ({
        province: "mazowieckie",
        power: 200,
      })),
      ...Array.from({ length: 4 }, () => ({ province: "lubuskie" })),
      ...Array.from({ length: 5 }, () => ({})),
    ]);

    expect(summary.byProvince).toEqual({
      mazowieckie: { dc: { points: 5, median: 2, p10: 2, p90: 2 } },
    });
  });

  it("reports per-minute prices apart from kWh prices", () => {
    const older = "2026-11-01T10:00:00+01:00";
    const min = (value: string, ts = TS) => price(value, ts, "min");
    const kwh = price("2.00");
    const summary = summarize([
      { prices: [kwh, min("0.40"), min("0.00"), min("0.60"), min("9", older)] },
      { prices: [kwh, min("10.00")] },
      { prices: [kwh, min("0.10")] },
      { prices: [kwh, min("0.00"), min("0.30", older)] },
      { prices: [kwh, min("0.30", "2025-01-01T10:00:00+01:00")] },
      { prices: [min("0.30")] },
    ]);

    expect(summary.perMinute).toEqual({ points: 3, median: 0.5 });
    expect(summary.overall).toMatchObject({ points: 5, median: 2 });
  });

  it("omits operators with fewer than 5 points", () => {
    const summary = summarize([
      ...Array.from({ length: 5 }, () => ({ operatorId: 7 })),
      ...Array.from({ length: 4 }, () => ({ operatorId: 7, power: 200 })),
      ...Array.from({ length: 4 }, () => ({ operatorId: 8 })),
    ]);

    expect(summary.byOperator).toEqual({
      "7": { dc: { points: 5, median: 2, p10: 2, p90: 2 } },
    });
  });

  it("skips points that are not on an electric station", () => {
    const summary = summarize([{ stationType: "G" }]);

    expect(summary.overall).toBeNull();
    expect(summary.droppedPoints).toEqual({
      noKwhPrice: 0,
      implausible: 0,
      stale: 0,
    });
  });

  it("returns null stats for empty input", () => {
    expect(summarize([])).toEqual({
      overall: null,
      byPowerClass: { ac: null, dc: null, hpc: null },
      byOperator: {},
      byProvince: {},
      perMinute: null,
      unclassifiedPoints: 0,
      droppedPoints: { noKwhPrice: 0, implausible: 0, stale: 0 },
    });
  });
});
