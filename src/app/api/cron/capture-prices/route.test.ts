import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isCronAuthorized } from "@/lib/cron/authorize";
import { capturePriceSummary } from "@/server/jobs/capture-price-summary";

import { GET } from "./route";

vi.mock("@/lib/cron/authorize", () => ({
  isCronAuthorized: vi.fn(),
  unauthorizedResponse: () => new Response(null, { status: 401 }),
}));
vi.mock("@/server/jobs/capture-price-summary", () => ({
  capturePriceSummary: vi.fn(),
}));

const request = () =>
  new NextRequest("http://localhost/api/cron/capture-prices");

const counts = {
  dynamic: 15000,
  points: 15000,
  stations: 7000,
  pools: 6000,
  priced: 13000,
  resolved: 13000,
  summarized: 10000,
};

describe("capture-prices cron route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isCronAuthorized).mockReturnValue(true);
  });

  it("rejects an unauthorized call without running the job", async () => {
    vi.mocked(isCronAuthorized).mockReturnValue(false);

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(capturePriceSummary).not.toHaveBeenCalled();
  });

  it("returns the job result", async () => {
    vi.mocked(capturePriceSummary).mockResolvedValue({
      date: "2026-12-29",
      status: "captured",
      counts,
    });

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      date: "2026-12-29",
      status: "captured",
    });
  });

  it("fails a skipped run and logs the reason and counts", async () => {
    const log = vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const result = {
      date: "2026-12-29",
      status: "skipped" as const,
      reason: "too few pools",
      counts: { ...counts, pools: 10 },
    };
    vi.mocked(capturePriceSummary).mockResolvedValue(result);

    const response = await GET(request());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual(result);
    expect(log).toHaveBeenCalledWith(
      "[cron/capture-prices] Skipped: too few pools",
      JSON.stringify(result.counts),
    );
  });

  it("returns 500 when the job fails", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(capturePriceSummary).mockRejectedValue(new Error("boom"));

    const response = await GET(request());

    expect(response.status).toBe(500);
  });
});
