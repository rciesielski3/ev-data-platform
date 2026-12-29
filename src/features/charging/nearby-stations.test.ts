import { describe, expect, it } from "vitest";

import {
  findNearestStations,
  groupByPosition,
  packStations,
  searchNearby,
  toNearbyStation,
  unpackStations,
  type NearbyStation,
} from "@/features/charging/nearby-stations";

const origin = { latitude: 52.2297, longitude: 21.0122 };

const station = (
  id: string,
  latitude: number,
  connectors: NearbyStation["connectors"] = [["CCS2", 50]],
): NearbyStation => ({ id, name: id, latitude, longitude: 21.0122, operator: "Op", connectors });

describe("findNearestStations", () => {
  it("returns stations nearest first with straight-line distance and max power", () => {
    const result = findNearestStations(
      [station("far", 53.2297), station("near", 52.2387)],
      origin,
      {},
    );

    expect(result.map((item) => item.id)).toEqual(["near", "far"]);
    expect(result[0].distanceKm).toBeCloseTo(1, 1);
    expect(result[1].distanceKm).toBeCloseTo(111.2, 0);
    expect(result[0].maxPowerKw).toBe(50);
  });

  it("limits the result to 10 by default", () => {
    const stations = Array.from({ length: 15 }, (_, index) => station(`s${index}`, 52.3 + index / 100));

    expect(findNearestStations(stations, origin, {})).toHaveLength(10);
    expect(findNearestStations(stations, origin, {}, 3)).toHaveLength(3);
  });

  it("requires connector type and power on the same connector, ignoring case", () => {
    const stations = [
      station("split", 52.23, [["Type 2", 150], ["CCS2", 22]]),
      station("match", 52.3, [["CCS2", 150]]),
      station("no-power", 52.23, [["CCS2", null]]),
    ];

    const result = findNearestStations(stations, origin, { connector: "ccs2", minPowerKw: 100 });

    expect(result.map((item) => item.id)).toEqual(["match"]);
  });

  it("returns nothing for an empty list", () => {
    expect(findNearestStations([], origin, {})).toEqual([]);
  });
});

describe("searchNearby", () => {
  it("still lists distant matches when the filters, not the position, make them distant", () => {
    const stations = [station("slow", 52.23, [["Type 2", 22]]), station("fast", 54.0, [["CCS2", 150]])];

    const { results, isFar } = searchNearby(stations, origin, { minPowerKw: 100 });

    expect(isFar).toBe(false);
    expect(results.map((item) => item.id)).toEqual(["fast"]);
  });

  it("returns no list when even the closest station of any kind is over 100 km away", () => {
    const { results, isFar } = searchNearby([station("a", 52.23)], { latitude: 48.85, longitude: 2.35 }, {});

    expect(isFar).toBe(true);
    expect(results).toEqual([]);
  });
});

describe("groupByPosition", () => {
  it("puts stations sharing coordinates under one marker, keeping the order", () => {
    const [a, b, c] = findNearestStations(
      [station("a", 52.23), station("b", 52.23), station("c", 52.3)],
      origin,
      {},
    );

    expect(groupByPosition([a, b, c]).map((group) => group.map((item) => item.id))).toEqual([["a", "b"], ["c"]]);
  });
});

describe("packStations", () => {
  it("survives a round trip", () => {
    const stations = [station("a", 52.23, [["CCS2", 50], ["Type 2", null]])];

    expect(unpackStations(packStations(stations))).toEqual(stations);
  });
});

describe("toNearbyStation", () => {
  const source = {
    id: "1",
    name: null,
    externalCode: "PL-X",
    latitude: 52,
    longitude: 21,
    operator: { name: "City Energy", normalizedName: "city energy" },
    connectors: [{ connectorType: "CCS2", powerKw: 50 }],
  };

  it("keeps only the fields the browser needs, falling back to the station code", () => {
    expect(toNearbyStation(source)).toEqual({
      id: "1",
      name: "PL-X",
      latitude: 52,
      longitude: 21,
      operator: "City Energy",
      connectors: [["CCS2", 50]],
    });
  });

  it("drops repeated identical connectors to keep the index small", () => {
    const connector = { connectorType: "CCS2", powerKw: 50 };

    expect(toNearbyStation({ ...source, connectors: [connector, connector] }).connectors).toEqual([["CCS2", 50]]);
  });

  it("uses the shared fallback label when there is no name or code", () => {
    expect(toNearbyStation({ ...source, externalCode: null }).name).toBe("Charging station");
  });
});
