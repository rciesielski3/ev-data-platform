import { describe, expect, it } from "vitest";

import { budgetScopeFor, isHeavyMapRequest, isHeavyStationsRequest } from "./budget-scope";

describe("isHeavyStationsRequest", () => {
  it("treats the unfiltered first page as light", () => {
    expect(isHeavyStationsRequest({ page: 1 })).toBe(false);
  });

  it.each([
    { q: "tesla" },
    { location: "Warszawa" },
    { operator: "orlen" },
    { connector: "CCS" },
    { minPowerKw: 50 },
    { page: 2 },
  ])("treats %o as heavy", (override) => {
    expect(isHeavyStationsRequest({ page: 1, ...override })).toBe(true);
  });
});

describe("isHeavyMapRequest", () => {
  it("treats the unfiltered map as light", () => {
    expect(isHeavyMapRequest({})).toBe(false);
  });

  it.each([{ province: "Mazowieckie" }, { connector: "CCS" }, { minPowerKw: 22 }])(
    "treats %o as heavy",
    (filters) => {
      expect(isHeavyMapRequest(filters)).toBe(true);
    },
  );
});

describe("budgetScopeFor", () => {
  it("maps heavy requests to the filtered scope", () => {
    expect(budgetScopeFor(true)).toBe("filtered");
    expect(budgetScopeFor(false)).toBe("all");
  });
});
