import { describe, expect, it } from "vitest";

import { mapBudgetScope, stationsBudgetScope } from "./budget-scope";

describe("stationsBudgetScope", () => {
  it("keeps the unfiltered first page live", () => {
    expect(stationsBudgetScope({ page: 1 })).toBe("all");
  });

  it.each([
    { q: "tesla" },
    { operator: "orlen" },
    { connector: "CCS" },
    { minPowerKw: 50 },
    { page: 2 },
    { location: "mazowieckie" },
  ])("serves %o from the snapshot", (override) => {
    expect(stationsBudgetScope({ page: 1, ...override })).toBe("filtered");
  });

  it("keeps free-text location live because the snapshot cannot match it like the database", () => {
    expect(stationsBudgetScope({ page: 1, location: "00-001" })).toBe("all");
    expect(stationsBudgetScope({ page: 2, q: "tesla", location: "Gmina Test" })).toBe("all");
  });
});

describe("mapBudgetScope", () => {
  it("keeps the unfiltered map live", () => {
    expect(mapBudgetScope({})).toBe("all");
  });

  it.each([{ province: "Mazowieckie" }, { connector: "CCS" }, { minPowerKw: 22 }])(
    "serves %o from the snapshot",
    (filters) => {
      expect(mapBudgetScope(filters)).toBe("filtered");
    },
  );
});
