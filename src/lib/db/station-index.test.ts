import { describe, expect, it, vi } from "vitest";

import { packStations, toNearbyStation } from "@/features/charging/nearby-stations";
import snapshot from "@/data/fallback/stations.json";

vi.mock("next/cache", () => ({ unstable_cache: (load: unknown) => load }));

describe("station index cache entry", () => {
  it("stays well under the 2 MB unstable_cache limit for the real station set", () => {
    const packed = packStations(
      snapshot.stations.map((station) =>
        toNearbyStation({ ...station, id: station.dbId ?? station.id }),
      ),
    );
    const entry = JSON.stringify({ kind: "FETCH", data: { body: JSON.stringify(packed) } });

    expect(snapshot.stations.length).toBeGreaterThan(7000);
    expect(Buffer.byteLength(entry)).toBeLessThan(1_600_000);
  });
});
