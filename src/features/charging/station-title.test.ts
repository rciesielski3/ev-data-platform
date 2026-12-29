import { describe, expect, it } from "vitest";

import {
  buildStationMetaDescription,
  buildStationMetaTitle,
  pickReadableStationName,
} from "@/features/charging/station-title";
import type { StationSummaryParts } from "@/features/charging/station-summary";

const messages: Record<string, string> = {
  metaTitle: "{name}, {city} - stacja ładowania | EVSource",
  metaTitleFallback: "{name} - stacja ładowania | EVSource",
  metaTitleWithPower: "{name}, {city} - stacja ładowania {power} | EVSource",
  metaTitleFallbackWithPower: "{name} - stacja ładowania {power} | EVSource",
  metaTitleOperator: "{operator}",
  metaTitleGeneric: "Stacja EV",
  metaDescriptionLead: "{subject} - stacja ładowania samochodów elektrycznych.",
  metaDescriptionFacts: "Złącza: {connectors}, moc do {power}.",
  metaDescriptionConnectors: "Złącza: {connectors}.",
  metaDescriptionPower: "Moc do {power}.",
  metaDescriptionTail: "Adres, mapa i dane z rejestru EIPA/UDT.",
};

const tReal = (key: string, params: Record<string, string | number> = {}) =>
  (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name]));

const fullParts: StationSummaryParts = {
  hasOperator: true,
  operatorLabel: "GreenWay",
  city: "Warszawa",
  connectorLabels: ["CCS2"],
  powerLabel: "150 kW",
};

describe("pickReadableStationName", () => {
  it("skips numeric-only and blank candidates", () => {
    expect(pickReadableStationName(["12345", "  ", null])).toBeNull();
  });

  it("returns the first candidate containing a letter, trimmed", () => {
    expect(pickReadableStationName(["12345", " Stacja Centrum ", "X1"])).toBe(
      "Stacja Centrum",
    );
  });
});

describe("buildStationMetaTitle", () => {
  it("uses operator, city and power when all are known", () => {
    expect(buildStationMetaTitle(fullParts, null, tReal)).toBe(
      "GreenWay, Warszawa - stacja ładowania 150 kW | EVSource",
    );
  });

  it("falls back to the generic subject for numeric names with no operator", () => {
    const parts = { ...fullParts, hasOperator: false, powerLabel: null };
    expect(buildStationMetaTitle(parts, null, tReal)).toBe(
      "Stacja EV, Warszawa - stacja ładowania | EVSource",
    );
  });

  it("keeps a readable station name over the operator so titles stay unique per station", () => {
    expect(buildStationMetaTitle(fullParts, "Centrum", tReal)).toBe(
      "Centrum, Warszawa - stacja ładowania 150 kW | EVSource",
    );
  });

  it("omits the city segment when the city is unknown", () => {
    const parts = { ...fullParts, city: null };
    expect(buildStationMetaTitle(parts, null, tReal)).toBe(
      "GreenWay - stacja ładowania 150 kW | EVSource",
    );
  });
});

describe("buildStationMetaTitle with real wording", () => {
  it("puts the name and city first and stays within 60 characters", () => {
    const title = buildStationMetaTitle(fullParts, "Lidl Rdestowa", tReal);
    expect(title).toBe("Lidl Rdestowa, Warszawa - stacja ładowania 150 kW | EVSource");
    expect(title.length).toBeLessThanOrEqual(60);
  });

  it("drops the power when the title would exceed 60 characters", () => {
    const title = buildStationMetaTitle(fullParts, "Decathlon Komorniki Centrum Handlowe", tReal);
    expect(title).toBe("Decathlon Komorniki Centrum Handlowe, Warszawa - stacja ładowania | EVSource");
  });

  it("falls back to the operator and generic subjects", () => {
    expect(buildStationMetaTitle({ ...fullParts, city: null, powerLabel: null }, null, tReal)).toBe(
      "GreenWay - stacja ładowania | EVSource",
    );
    expect(
      buildStationMetaTitle({ ...fullParts, hasOperator: false, city: null, powerLabel: null }, null, tReal),
    ).toBe("Stacja EV - stacja ładowania | EVSource");
  });
});

describe("buildStationMetaDescription", () => {
  const parts: StationSummaryParts = {
    hasOperator: true,
    operatorLabel: "Lidl",
    city: "Wrocław",
    connectorLabels: ["CCS2", "Type 2"],
    powerLabel: "150 kW",
  };

  it("includes name, city, operator, connectors, power and source within 155 characters", () => {
    const description = buildStationMetaDescription(parts, "Rdestowa", tReal);
    expect(description).toBe(
      "Rdestowa, Wrocław (Lidl) - stacja ładowania samochodów elektrycznych. Złącza: CCS2, Type 2, moc do 150 kW. Adres, mapa i dane z rejestru EIPA/UDT.",
    );
    expect(description.length).toBeLessThanOrEqual(155);
  });

  it("does not repeat the operator when the name already contains it", () => {
    expect(buildStationMetaDescription(parts, "Lidl Rdestowa", tReal)).toContain(
      "Lidl Rdestowa, Wrocław - stacja",
    );
  });

  it("omits missing facts and city gracefully", () => {
    const description = buildStationMetaDescription(
      { ...parts, city: null, connectorLabels: [], powerLabel: null },
      null,
      tReal,
    );
    expect(description).toBe(
      "Lidl - stacja ładowania samochodów elektrycznych. Adres, mapa i dane z rejestru EIPA/UDT.",
    );
  });

  it("uses only the available fact", () => {
    expect(buildStationMetaDescription({ ...parts, powerLabel: null }, "X", tReal)).toContain(
      "Złącza: CCS2, Type 2. Adres",
    );
    expect(buildStationMetaDescription({ ...parts, connectorLabels: [] }, "X", tReal)).toContain(
      "Moc do 150 kW. Adres",
    );
  });

  it("drops trailing sentences when too long", () => {
    const description = buildStationMetaDescription(
      { ...parts, connectorLabels: ["CCS2", "Type 2", "CHAdeMO", "Tesla"] },
      "Bardzo długa nazwa stacji ładowania przy centrum handlowym",
      tReal,
    );
    expect(description.length).toBeLessThanOrEqual(155);
    expect(description).not.toContain("EIPA");
  });
});
