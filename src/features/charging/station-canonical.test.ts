import { describe, expect, it } from "vitest";

import type { FallbackStationRecord } from "@/features/charging/fallback-stations";
import { resolveCanonicalStationId } from "@/features/charging/station-canonical";

const pool = {
  accessibility: "Parking P1",
  operating_hours: [{ weekday: 1, from_time: "00:00", to_time: "23:59" }],
  closing_hours: [],
};

const base: FallbackStationRecord = {
  id: "1",
  dbId: "cbbb",
  name: "Adgar Plaza Public",
  city: "Warszawa",
  province: "mazowieckie",
  latitude: 52.18,
  longitude: 21,
  address: "Postępu 17A",
  externalCode: "PL-1",
  sourceUpdatedAt: "2026-01-01T00:00:00.000Z",
  postalCode: "02-676",
  importedAt: "2026-06-01T00:00:00.000Z",
  rawPayload: {
    pool,
    resolvedPaymentMethods: ["Karta", "Aplikacja"],
    resolvedAuthMethods: ["RFID"],
  },
  acceptedPaymentMethods: ["PAYMENT_CARD"],
  authenticationTypes: ["RFID"],
  operator: { name: "Op", normalizedName: "op" },
  connectors: [
    { connectorType: "type2", powerKw: 22, cableAttached: false },
    { connectorType: "type2", powerKw: 22, cableAttached: true },
  ],
};

const sibling = (changes: Partial<FallbackStationRecord> = {}): FallbackStationRecord => ({
  ...base,
  id: "2",
  dbId: "caaa",
  externalCode: "PL-2",
  sourceUpdatedAt: "2026-02-02T00:00:00.000Z",
  importedAt: "2026-07-07T00:00:00.000Z",
  ...changes,
});

const canonicalOfBase = (other: FallbackStationRecord) => resolveCanonicalStationId([base, other], "cbbb");

describe("resolveCanonicalStationId", () => {
  it("points identical siblings at the smallest database id", () => {
    const stations = [base, sibling({ id: "3", dbId: "cccc" }), sibling()];

    expect(["caaa", "cbbb", "cccc"].map((id) => resolveCanonicalStationId(stations, id))).toEqual([
      "caaa",
      "caaa",
      "caaa",
    ]);
  });

  it("ignores the order of connectors and payment methods", () => {
    expect(
      canonicalOfBase(
        sibling({
          connectors: [...base.connectors].reverse(),
          rawPayload: { ...base.rawPayload, resolvedPaymentMethods: ["Aplikacja", "Karta"] },
        }),
      ),
    ).toBe("caaa");
  });

  it.each<[string, Partial<FallbackStationRecord>]>([
    ["name", { name: "Adgar Plaza Private" }],
    ["address", { address: "Postępu 17B" }],
    ["coordinates", { latitude: 52.180001 }],
    ["operator", { operator: { name: "Other", normalizedName: "other" } }],
    ["cable", { connectors: [base.connectors[0], base.connectors[0]] }],
    ["power", { connectors: [base.connectors[0], { ...base.connectors[1], powerKw: 11 }] }],
    ["connector count", { connectors: [base.connectors[0]] }],
    ["accessibility", { rawPayload: { ...base.rawPayload, pool: { ...pool, accessibility: "Parking P2" } } }],
    ["opening hours", { rawPayload: { ...base.rawPayload, pool: { ...pool, operating_hours: [] } } }],
    ["payment methods", { rawPayload: { ...base.rawPayload, resolvedPaymentMethods: ["Karta"] } }],
    ["authentication", { rawPayload: { ...base.rawPayload, resolvedAuthMethods: ["SMS"] } }],
    ["completeness", { acceptedPaymentMethods: [], authenticationTypes: [] }],
  ])("keeps stations that differ in %s apart", (_field, changes) => {
    expect(canonicalOfBase(sibling(changes))).toBe("cbbb");
  });

  it("separates unnamed stations that show their external code as the title", () => {
    const stations = [{ ...base, name: null }, sibling({ name: null })];

    expect(resolveCanonicalStationId(stations, "cbbb")).toBe("cbbb");
  });

  it("does not group a record the page cannot render from the snapshot", () => {
    expect(canonicalOfBase(sibling({ rawPayload: undefined }))).toBe("cbbb");
    expect(canonicalOfBase(sibling({ dbId: undefined }))).toBe("cbbb");
  });

  it("returns an id that is not in the snapshot unchanged", () => {
    expect(resolveCanonicalStationId([base, sibling()], "czzz")).toBe("czzz");
  });
});
