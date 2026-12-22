import { describe, expect, it } from "vitest";

import {
  buildOperatorFilterOptions,
  buildStationConnectorSummary,
  buildStationSearchHref,
  buildStationFreshnessRunWhere,
  buildStationWhere,
  cleanConnectorFilter,
  cleanFilterText,
  cleanProvinceFilter,
  parseMinPowerKw,
  parseStationSearchParams,
} from "@/features/charging/station-search";

describe("parseStationSearchParams", () => {
  it("normalizes text filters and numeric paging values", () => {
    const filters = parseStationSearchParams({
      q: "  hub  ",
      connector: " ccs2 ",
      minPowerKw: " 50 ",
      operator: " greenway ",
      location: " warsaw ",
      page: "3",
    });

    expect(filters).toEqual({
      q: "hub",
      connector: "ccs2",
      minPowerKw: 50,
      operator: "greenway",
      location: "warsaw",
      page: 3,
    });
  });

  it("falls back to the first page and omits invalid minimum power", () => {
    const filters = parseStationSearchParams({
      minPowerKw: "-20",
      page: "nope",
    });

    expect(filters).toEqual({ page: 1 });
  });

  it("normalizes huge page values to a safe maximum", () => {
    const filters = parseStationSearchParams({
      page: "999999999",
    });

    expect(filters.page).toBe(500);
  });

  it("falls back to the first page for decimal page values", () => {
    const filters = parseStationSearchParams({
      page: "2.5",
    });

    expect(filters).toEqual({ page: 1 });
  });

  it("omits empty and whitespace-only text filters", () => {
    const filters = parseStationSearchParams({
      q: "",
      connector: "   ",
      operator: "\t",
      location: "\n",
      page: "1",
    });

    expect(filters).toEqual({ page: 1 });
  });
});

describe("buildStationWhere", () => {
  it("builds connector and minimum power filters against station connectors", () => {
    const where = buildStationWhere({
      connector: "CCS2",
      minPowerKw: 150,
      page: 1,
    });

    expect(where).toEqual({
      AND: [
        {
          connectors: {
            some: {
              connectorType: { equals: "CCS2", mode: "insensitive" },
              powerKw: { gte: 150 },
            },
          },
        },
      ],
    });
  });

  it("builds case-insensitive operator and location filters", () => {
    const where = buildStationWhere({
      operator: "Orlen",
      location: "Krakow",
      page: 1,
    });

    expect(where).toEqual({
      AND: [
        {
          operator: {
            OR: [
              { name: { contains: "Orlen", mode: "insensitive" } },
              { normalizedName: { contains: "Orlen", mode: "insensitive" } },
            ],
          },
        },
        {
          OR: [
            { city: { contains: "Krakow", mode: "insensitive" } },
            { province: { contains: "Krakow", mode: "insensitive" } },
            { district: { contains: "Krakow", mode: "insensitive" } },
            { community: { contains: "Krakow", mode: "insensitive" } },
            { address: { contains: "Krakow", mode: "insensitive" } },
            { postalCode: { contains: "Krakow", mode: "insensitive" } },
          ],
        },
      ],
    });
  });

  it("adds a nearby coordinate bounding box when geocoding finds the location", () => {
    const where = buildStationWhere(
      {
        location: "Krakow",
        page: 1,
      },
      {
        latitude: 50.0614,
        longitude: 19.9366,
        radiusKm: 10,
      },
    );

    expect(where).toEqual({
      AND: [
        {
          OR: [
            { city: { contains: "Krakow", mode: "insensitive" } },
            { province: { contains: "Krakow", mode: "insensitive" } },
            { district: { contains: "Krakow", mode: "insensitive" } },
            { community: { contains: "Krakow", mode: "insensitive" } },
            { address: { contains: "Krakow", mode: "insensitive" } },
            { postalCode: { contains: "Krakow", mode: "insensitive" } },
            {
              latitude: { gte: 49.9713, lte: 50.1515 },
              longitude: { gte: 19.7963, lte: 20.0769 },
            },
          ],
        },
      ],
    });
  });

  it("combines q, connector, minimum power, operator, and location filters as AND clauses", () => {
    const where = buildStationWhere({
      q: "hub",
      connector: "CCS2",
      minPowerKw: 150,
      operator: "Orlen",
      location: "Krakow",
      page: 1,
    });

    expect(where).toEqual({
      AND: [
        {
          OR: [
            { name: { contains: "hub", mode: "insensitive" } },
            { externalCode: { contains: "hub", mode: "insensitive" } },
            { city: { contains: "hub", mode: "insensitive" } },
            { address: { contains: "hub", mode: "insensitive" } },
            {
              operator: {
                OR: [
                  { name: { contains: "hub", mode: "insensitive" } },
                  {
                    normalizedName: {
                      contains: "hub",
                      mode: "insensitive",
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          connectors: {
            some: {
              connectorType: { equals: "CCS2", mode: "insensitive" },
              powerKw: { gte: 150 },
            },
          },
        },
        {
          operator: {
            OR: [
              { name: { contains: "Orlen", mode: "insensitive" } },
              {
                normalizedName: {
                  contains: "Orlen",
                  mode: "insensitive",
                },
              },
            ],
          },
        },
        {
          OR: [
            { city: { contains: "Krakow", mode: "insensitive" } },
            { province: { contains: "Krakow", mode: "insensitive" } },
            { district: { contains: "Krakow", mode: "insensitive" } },
            { community: { contains: "Krakow", mode: "insensitive" } },
            { address: { contains: "Krakow", mode: "insensitive" } },
            { postalCode: { contains: "Krakow", mode: "insensitive" } },
          ],
        },
      ],
    });
  });
});

describe("buildOperatorFilterOptions", () => {
  it("excludes technical EIPA operator identifiers from user-facing options", () => {
    const options = buildOperatorFilterOptions([
      { normalizedName: "greenway", name: "GreenWay Polska" },
      { normalizedName: "eipa-operator-123", name: null },
      { normalizedName: "orlen", name: " eipa-operator-456 " },
      { normalizedName: "pge", name: "PGE Nowa Energia" },
    ]);

    expect(options).toEqual([
      { key: "greenway", value: "GreenWay Polska" },
      { key: "orlen", value: "orlen" },
      { key: "pge", value: "PGE Nowa Energia" },
    ]);
  });
});

describe("buildStationConnectorSummary", () => {
  it("renders normalized connector labels with current type metadata", () => {
    const summary = buildStationConnectorSummary([
      { connectorType: "Combined Charging System 2", powerKw: 150 },
      { connectorType: "type-2", powerKw: 22 },
      { connectorType: "cha de mo", powerKw: null },
    ]);

    expect(summary).toEqual([
      {
        currentType: "DC",
        key: "connector-0",
        label: "CCS2 150 kW",
        title: "CCS2 connector (DC), up to 150 kW",
      },
      {
        currentType: "AC",
        key: "connector-1",
        label: "Type 2 22 kW",
        title: "Type 2 connector (AC), up to 22 kW",
      },
      {
        currentType: "DC",
        key: "connector-2",
        label: "CHAdeMO",
        title: "CHAdeMO connector (DC)",
      },
    ]);
  });

  it("preserves connector ids for stable duplicate connector chip keys", () => {
    const summary = buildStationConnectorSummary([
      { id: "connector-a", connectorType: "type-2", powerKw: 22 },
      { id: "connector-b", connectorType: "type-2", powerKw: 22 },
    ]);

    expect(summary.map((connector) => connector.key)).toEqual([
      "connector-a",
      "connector-b",
    ]);
    expect(summary[0].label).toBe(summary[1].label);
    expect(summary[0].title).toBe(summary[1].title);
  });
});

describe("buildStationFreshnessRunWhere", () => {
  it("limits station freshness to completed charging imports with upserted records", () => {
    expect(buildStationFreshnessRunWhere()).toEqual({
      status: {
        in: ["SUCCESS", "PARTIAL"],
      },
      recordsUpserted: {
        gt: 0,
      },
      completedAt: {
        not: null,
      },
      source: {
        key: {
          in: ["eipa", "ocm"],
        },
      },
    });
  });
});

describe("buildStationSearchHref", () => {
  it("preserves active filters and replaces the page parameter", () => {
    const href = buildStationSearchHref(
      {
        q: "hub",
        connector: "ccs2",
        minPowerKw: 50,
        operator: "greenway",
        location: "warsaw",
        page: 1,
      },
      2,
    );

    expect(href).toBe(
      "/stations?q=hub&connector=ccs2&minPowerKw=50&operator=greenway&location=warsaw&page=2",
    );
  });

  it("omits empty filters from pagination hrefs", () => {
    const href = buildStationSearchHref(
      parseStationSearchParams({
        q: "",
        connector: "   ",
        operator: "\t",
        location: "\n",
        page: "1",
      }),
      2,
    );

    expect(href).toBe("/stations?page=2");
  });
});

describe("buildStationWhere with a full province name", () => {
  it("matches only that province, ignoring substring and nearby matches", () => {
    const where = buildStationWhere(
      { location: "Opolskie", page: 1 },
      { latitude: 50.67, longitude: 17.92, radiusKm: 10 },
    );

    expect(where).toEqual({ AND: [{ province: { equals: "opolskie", mode: "insensitive" } }] });
  });
});

describe("cleanFilterText", () => {
  it("truncates to 40 characters and trims the result", () => {
    expect(cleanFilterText("a".repeat(100))).toBe("a".repeat(40));
    expect(cleanFilterText(`${"a".repeat(39)} bcd`)).toBe("a".repeat(39));
  });

  it("returns undefined for blank or missing values", () => {
    expect(cleanFilterText("   ")).toBeUndefined();
  });

  it("never splits a surrogate pair and honours a custom limit", () => {
    expect(cleanFilterText(`${"a".repeat(39)}😀😀`)).toBe(`${"a".repeat(39)}😀`);
    expect(cleanFilterText("abcdef", 3)).toBe("abc");
    expect(cleanFilterText(undefined)).toBeUndefined();
  });
});

describe("parseMinPowerKw", () => {
  it("rounds down to the nearest offered power bucket", () => {
    expect(parseMinPowerKw("22")).toBe(22);
    expect(parseMinPowerKw("21")).toBe(11);
    expect(parseMinPowerKw("49.9")).toBe(22);
    expect(parseMinPowerKw("120")).toBe(100);
    expect(parseMinPowerKw("9999")).toBe(250);
  });

  it("omits values below the smallest bucket and non-numeric input", () => {
    expect(parseMinPowerKw("11")).toBe(11);
    expect(parseMinPowerKw("6")).toBeUndefined();
    expect(parseMinPowerKw("-5")).toBeUndefined();
    expect(parseMinPowerKw("abc")).toBeUndefined();
    expect(parseMinPowerKw("Infinity")).toBeUndefined();
    expect(parseMinPowerKw(undefined)).toBeUndefined();
  });
});

describe("parseStationSearchParams limits", () => {
  it("caps free-text filters at 40 characters and operator at 150", () => {
    const long = "x".repeat(200);
    const filters = parseStationSearchParams({
      q: long,
      connector: long,
      operator: long,
      location: long,
    });

    expect([filters.q, filters.location]).toEqual(Array(2).fill("x".repeat(40)));
    expect(filters.connector).toBeUndefined();
    expect(filters.operator).toBe("x".repeat(150));
    expect(
      parseStationSearchParams({ operator: "y".repeat(136) }).operator,
    ).toBe("y".repeat(136));
  });
});

describe("array and allowlist handling", () => {
  it("uses the first value when a parameter is repeated", () => {
    const filters = parseStationSearchParams({
      q: ["first", "second"],
      minPowerKw: ["50", "150"],
      page: ["3", "4"],
    });

    expect(filters).toMatchObject({ q: "first", minPowerKw: 50, page: 3 });
    expect(cleanFilterText([] as string[])).toBeUndefined();
  });

  it("accepts only known connector types, ignoring case", () => {
    expect(cleanConnectorFilter(" CCS2 ")).toBe("CCS2");
    expect(cleanConnectorFilter("chademo")).toBe("chademo");
    expect(cleanConnectorFilter("constructor")).toBeUndefined();
    expect(cleanConnectorFilter("'; drop table")).toBeUndefined();
  });

  it("accepts only the 16 voivodeships as province", () => {
    expect(cleanProvinceFilter("Mazowieckie")).toBe("Mazowieckie");
    expect(cleanProvinceFilter("opolskie")).toBe("opolskie");
    expect(cleanProvinceFilter("atlantis")).toBeUndefined();
  });
});
