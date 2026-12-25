"use client";

import { useTranslations } from "next-intl";

import {
  CONSENT_RESET_EVENT,
  CONSENT_STORAGE_KEY,
} from "@/features/consent/analytics-consent";

export const ConsentSettingsButton = () => {
  const t = useTranslations("consent");

  if (!process.env.NEXT_PUBLIC_GA4_ID) {
    return null;
  }

  return (
    <button
      type="button"
      className="mt-8 rounded-full border border-forest px-5 py-2.5 text-sm font-semibold text-forest transition-colors duration-300 hover:bg-forest hover:text-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      onClick={() => {
        try {
          localStorage.removeItem(CONSENT_STORAGE_KEY);
        } catch {}
        window.dispatchEvent(new Event(CONSENT_RESET_EVENT));
      }}
    >
      {t("change")}
    </button>
  );
};
