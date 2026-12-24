import { describe, expect, it } from "vitest";

import { buildLevelEmail, parseLevel, shouldNotifyLevelChange } from "./alert";

describe("parseLevel", () => {
  it("accepts known levels only", () => {
    expect(parseLevel("saving")).toBe("saving");
    expect(parseLevel("bogus")).toBeNull();
    expect(parseLevel(undefined)).toBeNull();
  });
});

describe("shouldNotifyLevelChange", () => {
  it("notifies when the level changes in either direction", () => {
    expect(shouldNotifyLevelChange("normal", "saving")).toBe(true);
    expect(shouldNotifyLevelChange("saving", "frozen")).toBe(true);
    expect(shouldNotifyLevelChange("frozen", "normal")).toBe(true);
  });

  it("stays quiet when the level is unchanged", () => {
    expect(shouldNotifyLevelChange("normal", "normal")).toBe(false);
    expect(shouldNotifyLevelChange("saving", "saving")).toBe(false);
  });

  it("with no previous value notifies only for a non-normal level", () => {
    expect(shouldNotifyLevelChange(null, "normal")).toBe(false);
    expect(shouldNotifyLevelChange(null, "saving")).toBe(true);
  });
});

describe("buildLevelEmail", () => {
  it("states the transition, usage and effect", () => {
    const email = buildLevelEmail("normal", "saving", 85.4, 100);
    expect(email.subject).toBe("Neon budget: normal -> saving (85.4 of 100 CU-h)");
    expect(email.text).toContain("changed from normal to saving");
    expect(email.text).toContain("85.4 of 100 CU-h");
    expect(email.text).toContain("snapshot");
  });

  it("handles a missing previous level", () => {
    const email = buildLevelEmail(null, "frozen", 96, 100);
    expect(email.subject).toBe("Neon budget: unknown -> frozen (96 of 100 CU-h)");
    expect(email.text).toContain("paused");
  });

  it("describes recovery", () => {
    const email = buildLevelEmail("saving", "normal", 4, 100);
    expect(email.subject).toContain("saving -> normal");
    expect(email.text).toContain("live data");
  });
});
