"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  CONSENT_RESET_EVENT,
  CONSENT_STORAGE_KEY,
  getGaCookieNames,
  parseConsentChoice,
  shouldLoadAnalytics,
  shouldShowBanner,
  type ConsentChoice,
} from "@/features/consent/analytics-consent";

const GA_ID = process.env.NEXT_PUBLIC_GA4_ID;
const SCRIPT_ID = "ga4-script";

type GaWindow = Record<string, unknown>;

const getGaWindow = () => window as unknown as GaWindow;

const readChoice = (): ConsentChoice | null => {
  try {
    return parseConsentChoice(localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
};

const storeChoice = (choice: ConsentChoice) => {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {}
};

const loadAnalytics = (gaId: string) => {
  const gaWindow = getGaWindow();
  gaWindow[`ga-disable-${gaId}`] = false;

  if (document.getElementById(SCRIPT_ID)) {
    return;
  }

  const dataLayer = (gaWindow.dataLayer as unknown[] | undefined) ?? [];
  gaWindow.dataLayer = dataLayer;
  // gtag.js only processes the Arguments object, so a rest-args arrow would be ignored
  gaWindow.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  };
  const gtag = gaWindow.gtag as (...args: unknown[]) => void;
  gtag("js", new Date());
  gtag("config", gaId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
  document.head.appendChild(script);
};

const disableAnalytics = (gaId: string) => {
  getGaWindow()[`ga-disable-${gaId}`] = true;

  const labels = window.location.hostname.split(".");
  const domains = [
    undefined,
    ...labels.slice(0, -1).map((_, index) => `.${labels.slice(index).join(".")}`),
  ];
  getGaCookieNames(document.cookie).forEach((name) => {
    domains.forEach((domain) => {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    });
  });
};

export const AnalyticsConsent = () => {
  const t = useTranslations("consent");
  const [choice, setChoice] = useState<ConsentChoice | null | undefined>(
    undefined,
  );

  useEffect(() => {
    const read = () => setChoice(readChoice());

    read();
    window.addEventListener(CONSENT_RESET_EVENT, read);
    window.addEventListener("storage", read);

    return () => {
      window.removeEventListener(CONSENT_RESET_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  useEffect(() => {
    if (choice === undefined || !GA_ID) {
      return;
    }

    if (shouldLoadAnalytics(GA_ID, choice)) {
      loadAnalytics(GA_ID);
    } else {
      disableAnalytics(GA_ID);
    }
  }, [choice]);

  const decide = (next: ConsentChoice) => {
    storeChoice(next);
    setChoice(next);
  };

  if (choice === undefined || !shouldShowBanner(GA_ID, choice)) {
    return null;
  }

  const buttonClass =
    "rounded-full border border-forest bg-cream px-5 py-2.5 text-sm font-semibold text-forest transition-colors duration-300 hover:bg-forest hover:text-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

  return (
    <div
      role="dialog"
      aria-label={t("title")}
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-2xl border border-forest/20 bg-sand-200 p-5 shadow-2xl shadow-forest/20 sm:inset-x-6 sm:bottom-6"
    >
      <p className="font-display text-lg font-semibold text-forest">
        {t("title")}
      </p>
      <p className="mt-2 text-sm leading-6 text-forest/80">
        {t("body")}{" "}
        <Link href="/privacy" className="font-semibold underline">
          {t("privacyLink")}
        </Link>
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={buttonClass} onClick={() => decide("granted")}>
          {t("accept")}
        </button>
        <button type="button" className={buttonClass} onClick={() => decide("denied")}>
          {t("reject")}
        </button>
      </div>
    </div>
  );
};
