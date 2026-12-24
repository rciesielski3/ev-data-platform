import { describe, expect, it } from "vitest";

import type { FallbackStationRecord } from "@/features/charging/fallback-stations";
import { toCanonicalStations, resolveCanonicalStationId } from "@/features/charging/station-canonical";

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
    { connectorType: "type2", powerKw: 22, cableAttached: true },
    { connectorType: "type2", powerKw: 11, cableAttached: true },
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

const snapshotOf = (...stations: FallbackStationRecord[]) => ({ generatedAt: "2026-03-01T00:00:00.000Z", stations });

const canonicalOfBase = (other: FallbackStationRecord) => resolveCanonicalStationId(snapshotOf(base, other), "cbbb");

describe("resolveCanonicalStationId", () => {
  it("points identical siblings at the smallest database id", () => {
    const snapshot = snapshotOf(base, sibling({ id: "3", dbId: "cccc" }), sibling());

    expect(["caaa", "cbbb", "cccc"].map((id) => resolveCanonicalStationId(snapshot, id))).toEqual([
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
    ["power", { connectors: [base.connectors[0], { ...base.connectors[1], powerKw: 7 }] }],
    ["connector count", { connectors: [base.connectors[0]] }],
    ["accessibility", { rawPayload: { ...base.rawPayload, pool: { ...pool, accessibility: "Parking P2" } } }],
    ["opening hours", { rawPayload: { ...base.rawPayload, pool: { ...pool, operating_hours: [] } } }],
    ["payment methods", { rawPayload: { ...base.rawPayload, resolvedPaymentMethods: ["Karta"] } }],
    ["authentication", { rawPayload: { ...base.rawPayload, resolvedAuthMethods: ["SMS"] } }],
    ["completeness", { acceptedPaymentMethods: [], authenticationTypes: [] }],
  ])("keeps stations that differ in %s apart", (_field, changes) => {
    expect(canonicalOfBase(sibling(changes))).toBe("cbbb");
  });

  it("groups stations that differ only in source dates, which the page computes at request time", () => {
    expect(canonicalOfBase(sibling({ sourceUpdatedAt: "2025-10-01T00:00:00.000Z" }))).toBe("caaa");
  });

  it("ignores the cable flag, which the page does not render", () => {
    const connectors = base.connectors.map((connector) => ({ ...connector, cableAttached: false }));

    expect(canonicalOfBase(sibling({ connectors }))).toBe("caaa");
  });

  it("separates unnamed stations that show their external code as the title", () => {
    const snapshot = snapshotOf({ ...base, name: null }, sibling({ name: null }));

    expect(resolveCanonicalStationId(snapshot, "cbbb")).toBe("cbbb");
  });

  it("does not group a record the page cannot render from the snapshot", () => {
    expect(canonicalOfBase(sibling({ rawPayload: undefined }))).toBe("cbbb");
    expect(canonicalOfBase(sibling({ dbId: undefined }))).toBe("cbbb");
  });

  it("returns an id that is not in the snapshot unchanged", () => {
    expect(resolveCanonicalStationId(snapshotOf(base, sibling()), "czzz")).toBe("czzz");
  });
});

describe("toCanonicalStations", () => {
  const snapshot = snapshotOf(base, sibling());
  const older = new Date("2026-01-01");
  const newer = new Date("2026-02-01");

  it("lists each group once under its canonical id with the latest update", () => {
    const stations = [
      { id: "cbbb", updatedAt: newer },
      { id: "caaa", updatedAt: older },
      { id: "czzz", updatedAt: older },
    ];

    expect(toCanonicalStations(snapshot, stations)).toEqual([
      { id: "caaa", updatedAt: newer },
      { id: "czzz", updatedAt: older },
    ]);
  });

  it("gives the same result whatever the order of the rows", () => {
    const rows = [
      { id: "caaa", updatedAt: older },
      { id: "cbbb", updatedAt: newer },
    ];

    expect(toCanonicalStations(snapshot, rows)).toEqual(toCanonicalStations(snapshot, [...rows].reverse()));
  });

  it("lists the canonical id even when only a sibling is in the database", () => {
    expect(toCanonicalStations(snapshot, [{ id: "cbbb", updatedAt: older }])).toEqual([
      { id: "caaa", updatedAt: older },
    ]);
  });
});
