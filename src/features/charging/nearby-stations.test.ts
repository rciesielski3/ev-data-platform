import { describe, expect, it } from "vitest";

import {
  findNearestStations,
  isFarFromPoland,
  toNearbyStation,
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

describe("isFarFromPoland", () => {
  it("flags a nearest station more than 100 km away", () => {
    expect(isFarFromPoland(100)).toBe(false);
    expect(isFarFromPoland(101)).toBe(true);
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

  it("uses the shared fallback label when there is no name or code", () => {
    expect(toNearbyStation({ ...source, externalCode: null }).name).toBe("Charging station");
  });
});
