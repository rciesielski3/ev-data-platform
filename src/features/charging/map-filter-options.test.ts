import { describe, expect, it } from "vitest";

import { buildMapOptions, resolveMapFilters, toMapStation } from "@/features/charging/map-filter-options";
import type { NearbyStation } from "@/features/charging/nearby-stations";
import { formatStationMapDto } from "@/features/charging/station-map";

const station = (overrides: Partial<NearbyStation> = {}): NearbyStation => ({
  id: "1",
  name: "Stacja",
  latitude: 52,
  longitude: 21,
  operator: "Orlen",
  connectors: [["CCS2", 150]],
  province: "mazowieckie",
  payments: 1,
  ...overrides,
});

const many = (count: number, operator: string) => Array.from({ length: count }, () => station({ operator }));

describe("buildMapOptions", () => {
  it("lists operators with at least 10 stations, sorted, without the unknown one", () => {
    const options = buildMapOptions([...many(10, "Ząb"), ...many(10, "Alfa"), ...many(9, "Mały"), ...many(20, "Unknown operator")]);

    expect(options.operators).toEqual(["Alfa", "Ząb"]);
  });

  it("lists each province and connector type once", () => {
    const options = buildMapOptions([
      station(),
      station({ province: null, connectors: [["Type 2", 22], ["CCS2", 50]] }),
    ]);

    expect(options.provinces).toEqual(["mazowieckie"]);
    expect(options.connectors).toEqual(["CCS2", "Type 2"]);
  });
});

describe("resolveMapFilters", () => {
  const options = { operators: ["Orlen"], provinces: [], connectors: [] };

  it("keeps an operator and payment from the allowlists", () => {
    expect(resolveMapFilters({ operator: "Orlen", payment: "card" }, options)).toMatchObject({ operator: "Orlen", payment: "card" });
  });

  it.each([
    [{ operator: "nobody", payment: "cash" }],
    [{ operator: ["Orlen", "Orlen"], payment: ["card", "online"] }],
  ])("drops unknown or repeated values %#", (params) => {
    const filters = resolveMapFilters(params, options);

    expect(filters.operator).toBeUndefined();
    expect(filters.payment).toBeUndefined();
  });
});

describe("toMapStation", () => {
  it("keeps the marker data and treats the placeholder name as unknown", () => {
    expect(formatStationMapDto(toMapStation(station({ name: "Charging station" })))).toMatchObject({
      name: "Unknown",
      operatorName: "Orlen",
      maxPowerKw: 150,
      province: "mazowieckie",
    });
  });
});
