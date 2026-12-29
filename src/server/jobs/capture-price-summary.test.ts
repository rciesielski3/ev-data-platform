import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildPriceSummary } from "../../features/pricing/price-summary";
import { prisma } from "../../lib/db/prisma";
import {
  fetchEipaDynamic,
  fetchEipaPoints,
  fetchEipaPools,
  fetchEipaStations,
} from "../../lib/sources/eipa/fetch";
import { capturePriceSummary } from "./capture-price-summary";

vi.mock("../../lib/sources/eipa/fetch", () => ({
  fetchEipaDynamic: vi.fn(),
  fetchEipaPoints: vi.fn(),
  fetchEipaStations: vi.fn(),
  fetchEipaPools: vi.fn(),
}));
vi.mock("../../features/pricing/price-summary", () => ({
  buildPriceSummary: vi.fn(),
}));
vi.mock("../../lib/db/prisma", () => ({
  prisma: { dailyPriceSummary: { upsert: vi.fn() } },
}));

const NOW = new Date("2026-12-29T02:13:00.000Z");
const DAY = new Date("2026-12-29T00:00:00.000Z");

const summaryWith = (points: number | null, operators = ["1"]) => ({
  overall:
    points === null ? null : { points, median: 2.4, p10: 1.85, p90: 3.25 },
  byOperator: Object.fromEntries(operators.map((id) => [id, {}])),
});

const givenSummary = (summary: ReturnType<typeof summaryWith>) =>
  vi.mocked(buildPriceSummary).mockReturnValue(summary as never);

describe("capturePriceSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchEipaDynamic).mockResolvedValue({ data: [], generated: "" });
    vi.mocked(fetchEipaPoints).mockResolvedValue({ data: [], generated: "" });
    vi.mocked(fetchEipaStations).mockResolvedValue({ data: [], generated: "" });
    vi.mocked(fetchEipaPools).mockResolvedValue({ data: [], generated: "" });
  });

  it("upserts today's row", async () => {
    const summary = summaryWith(5000);
    givenSummary(summary);

    const result = await capturePriceSummary(NOW);

    expect(prisma.dailyPriceSummary.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.dailyPriceSummary.upsert).toHaveBeenCalledWith({
      where: { date: DAY },
      update: { summary, capturedAt: NOW },
      create: { date: DAY, summary, capturedAt: NOW },
      select: { id: true },
    });
    expect(result).toEqual({ date: "2026-12-29", status: "captured" });
  });

  it("skips and writes nothing when overall is null", async () => {
    givenSummary(summaryWith(null));

    const result = await capturePriceSummary(NOW);

    expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();
    expect(result).toEqual({ date: "2026-12-29", status: "skipped" });
  });

  it("skips and keeps the old row when fewer than 5000 points are priced", async () => {
    givenSummary(summaryWith(4999));

    const result = await capturePriceSummary(NOW);

    expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();
    expect(result.status).toBe("skipped");
  });

  it("skips when no operator could be resolved, as with an empty pool export", async () => {
    givenSummary(summaryWith(10000, []));

    const result = await capturePriceSummary(NOW);

    expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();
    expect(result.status).toBe("skipped");
  });

  it("propagates a fetch error without writing", async () => {
    vi.mocked(fetchEipaPools).mockRejectedValue(new Error("HTTP 503"));

    await expect(capturePriceSummary(NOW)).rejects.toThrow("HTTP 503");

    expect(prisma.dailyPriceSummary.upsert).not.toHaveBeenCalled();
  });
});
