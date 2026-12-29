import { describe, expect, it, vi } from "vitest";

import { findSampledMapStations } from "@/lib/db/map-stations";

const rows = ["dolnośląskie", "mazowieckie", "śląskie"].flatMap((province, area) =>
  [0, 1, 2, 3].map((index) => ({ id: `${province}-${index}`, latitude: 50 + area + index / 10, longitude: 17 + area })),
);

const findMany = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/prisma", () => ({ prisma: { chargingStation: { findMany } } }));

describe("findSampledMapStations", () => {
  it("counts every match but loads details only for a spread sample", async () => {
    findMany.mockImplementation(async (args: { where?: { id?: { in: string[] } } }) => {
      const ids = args.where?.id?.in;
      return ids ? rows.filter((row) => ids.includes(row.id)) : rows;
    });

    const result = await findSampledMapStations({}, 3);

    expect(result.total).toBe(12);
    expect(result.stations.map((station) => station.id)).toEqual(["dolnośląskie-0", "mazowieckie-0", "śląskie-0"]);
  });
});
