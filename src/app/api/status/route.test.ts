import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/status/route";
import { DatabaseBudgetPausedError } from "@/lib/budget/database-budget-paused-error";

const mocks = vi.hoisted(() => ({ throwIfBudgetPaused: vi.fn() }));

vi.mock("@/lib/budget/budget-level", () => ({ throwIfBudgetPaused: mocks.throwIfBudgetPaused }));

describe("GET /api/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("answers 503 without logging when the database budget is paused", async () => {
    mocks.throwIfBudgetPaused.mockRejectedValueOnce(new DatabaseBudgetPausedError());

    const response = await GET();

    expect(response.status).toBe(503);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 503 and logs when reading the status fails", async () => {
    mocks.throwIfBudgetPaused.mockResolvedValueOnce(undefined);

    const response = await GET();

    expect(response.status).toBe(503);
    expect(console.error).toHaveBeenCalled();
  });
});
