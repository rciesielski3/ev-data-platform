import { describe, expect, it } from "vitest";

import { getStationRekeys } from "@/lib/sources/eipa/rekey";

const row = (
  id: string,
  sourceRecordId: string,
  externalCode: string | null,
  isManualOverride = false,
) => ({
  id,
  sourceRecordId,
  externalCode,
  isManualOverride,
  latitude: 52,
  longitude: 21,
});

const station = (
  sourceRecordId: string,
  externalCode: string | null,
  latitude = 52,
  longitude = 21,
) => ({ sourceRecordId, externalCode, latitude, longitude });

const rekeys = (
  existing: ReturnType<typeof row>[],
  exportStations: ReturnType<typeof station>[],
) => getStationRekeys({ existing, exportStations });

describe("getStationRekeys", () => {
  it("matches a reassigned id by external code", () => {
    expect(rekeys([row("a", "1", "PL-1")], [station("2", "PL-1")])).toEqual([
      {
        id: "a",
        fromSourceRecordId: "1",
        toSourceRecordId: "2",
        isNearby: true,
      },
    ]);
  });

  it.each([
    [52.0036, 21],
    [52, 21.006],
  ])("treats a station about 400 m away (%d, %d) as nearby", (lat, lng) => {
    expect(
      rekeys([row("a", "1", "PL-1")], [station("2", "PL-1", lat, lng)]),
    ).toMatchObject([{ isNearby: true }]);
  });

  it.each([
    [52.0054, 21],
    [52, 21.008],
    [Number.NaN, 21],
  ])("does not treat a station at (%d, %d) as nearby", (lat, lng) => {
    expect(
      rekeys([row("a", "1", "PL-1")], [station("2", "PL-1", lat, lng)]),
    ).toMatchObject([{ isNearby: false }]);
  });

  it("ignores incoming ids that already exist", () => {
    expect(
      rekeys(
        [row("a", "1", "PL-1"), row("b", "2", "PL-2")],
        [station("2", "PL-1")],
      ),
    ).toEqual([]);
  });

  it("ignores existing rows whose id is still in the export", () => {
    expect(
      rekeys(
        [row("a", "1", "PL-1")],
        [station("1", "PL-9"), station("2", "PL-1")],
      ),
    ).toEqual([]);
  });

  it("skips codes shared by several incoming stations", () => {
    expect(
      rekeys(
        [row("a", "1", "PL-1")],
        [station("2", "PL-1"), station("3", "PL-1")],
      ),
    ).toEqual([]);
  });

  it("skips codes shared by several stale rows, overrides included", () => {
    expect(
      rekeys(
        [row("a", "1", "PL-1"), row("b", "3", "PL-1", true)],
        [station("2", "PL-1")],
      ),
    ).toEqual([]);
  });

  it("never re-keys a manual override row", () => {
    expect(
      rekeys([row("a", "1", "PL-1", true)], [station("2", "PL-1")]),
    ).toEqual([]);
  });

  it("treats an override's id as already taken", () => {
    expect(
      rekeys(
        [row("a", "1", "PL-1"), row("b", "2", "PL-2", true)],
        [station("2", "PL-1")],
      ),
    ).toEqual([]);
  });

  it.each([null, "", "  "])("skips the empty code %j", (code) => {
    expect(rekeys([row("a", "1", code)], [station("2", code)])).toEqual([]);
  });

  it("skips a code that is only the station id fallback", () => {
    expect(rekeys([row("a", "1", "2")], [station("2", "2")])).toEqual([]);
  });
});
