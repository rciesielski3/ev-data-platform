import { describe, expect, it } from "vitest";

import {
  getGaCookieNames,
  parseConsentChoice,
  shouldLoadAnalytics,
  shouldShowBanner,
} from "./analytics-consent";

describe("parseConsentChoice", () => {
  it("accepts only the two stored values", () => {
    expect(parseConsentChoice("granted")).toBe("granted");
    expect(parseConsentChoice("denied")).toBe("denied");
    expect(parseConsentChoice("yes")).toBeNull();
    expect(parseConsentChoice(null)).toBeNull();
  });
});

describe("shouldShowBanner", () => {
  it("asks only when analytics is configured and no choice was made", () => {
    expect(shouldShowBanner("G-TEST", null)).toBe(true);
    expect(shouldShowBanner("G-TEST", "denied")).toBe(false);
    expect(shouldShowBanner("G-TEST", "granted")).toBe(false);
    expect(shouldShowBanner(undefined, null)).toBe(false);
    expect(shouldShowBanner("", null)).toBe(false);
  });
});

describe("shouldLoadAnalytics", () => {
  it("loads only after explicit consent", () => {
    expect(shouldLoadAnalytics("G-TEST", "granted")).toBe(true);
    expect(shouldLoadAnalytics("G-TEST", null)).toBe(false);
    expect(shouldLoadAnalytics("G-TEST", "denied")).toBe(false);
    expect(shouldLoadAnalytics(undefined, "granted")).toBe(false);
  });
});

describe("getGaCookieNames", () => {
  it("returns only Google Analytics cookies", () => {
    expect(
      getGaCookieNames("NEXT_LOCALE=pl; _ga=GA1.1.1; _ga_ABC123=GS2.1; other=1"),
    ).toEqual(["_ga", "_ga_ABC123"]);
    expect(getGaCookieNames("")).toEqual([]);
  });
});
