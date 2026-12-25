export const CONSENT_STORAGE_KEY = "evsource-analytics-consent";
export const CONSENT_RESET_EVENT = "evsource:consent-reset";

export type ConsentChoice = "granted" | "denied";

export const parseConsentChoice = (value: string | null): ConsentChoice | null =>
  value === "granted" || value === "denied" ? value : null;

export const shouldShowBanner = (
  gaId: string | undefined,
  choice: ConsentChoice | null,
): boolean => Boolean(gaId) && choice === null;

export const shouldLoadAnalytics = (
  gaId: string | undefined,
  choice: ConsentChoice | null,
): boolean => Boolean(gaId) && choice === "granted";

export const getGaCookieNames = (cookieHeader: string): string[] =>
  cookieHeader
    .split(";")
    .map((part) => part.split("=")[0].trim())
    .filter((name) => /^_ga(_|$)/.test(name));
