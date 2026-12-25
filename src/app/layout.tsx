import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import Footer from "@/components/ui/Footer";
import Wordmark from "@/components/ui/Wordmark";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";
import MobileNav from "@/components/ui/MobileNav";
import NavLinks, { type NavLink } from "@/components/ui/NavLinks";
import type { SupportedLocale } from "@/lib/i18n/constants";
import { OG_IMAGE_PATH, SITE_URL } from "@/lib/config/site";
import { runStartupChecks } from "@/lib/config/startup-checks";
import { AnalyticsConsent } from "@/components/analytics/AnalyticsConsent";

import "leaflet/dist/leaflet.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  weight: "variable",
  axes: ["opsz"],
  display: "swap",
});

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("home");

  return {
    metadataBase: new URL(SITE_URL),
    title: t("title"),
    description: t("description"),
    openGraph: {
      type: "website",
      siteName: "evsource.pl",
      images: [
        {
          url: OG_IMAGE_PATH,
          width: 1200,
          height: 630,
          alt: "evsource.pl",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      images: [OG_IMAGE_PATH],
    },
  };
};

const generateJsonLd = async () => {
  const t = await getTranslations("home");

  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EVSource",
    description: t("description"),
    url: SITE_URL,
    logo: `${SITE_URL}/logo.svg`,
    sameAs: [
      "https://github.com/rciesielski3/EV-Data-Platform",
    ],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "Customer Service",
      email: "kontakt@evsource.pl",
    },
    founder: "Rafal Ciesielski",
  };
};

const RootLayout = async ({
  children,
}: Readonly<{ children: React.ReactNode }>) => {
  // Run startup verification on app initialization
  await runStartupChecks();

  const locale = (await getLocale()) as SupportedLocale;
  const messages = await getMessages();
  const t = await getTranslations("nav");
  const jsonLd = await generateJsonLd();

  const navLinks: NavLink[] = [
    { href: "/stations", label: t("stations") },
    { href: "/map", label: t("map") },
    { href: "/vehicles", label: t("vehicles") },
    {
      label: t("analysis"),
      dropdown: true,
      items: [
        { href: "/insights", label: t("insights") },
        { href: "/coverage", label: t("coverage") },
        { href: "/corridors", label: t("corridors") },
        { href: "/trends", label: t("trends") },
        { href: "/provinces", label: t("provinces") },
        { href: "/operators", label: t("operators") },
        { href: "/connectors", label: t("connectors") },
      ],
    },
    { href: "/blog", label: t("guides") },
    { href: "/reports", label: t("reports"), accent: true },
  ];

  const mobileNavLinks = navLinks.flatMap((link) =>
    "dropdown" in link ? link.items : [link],
  );

  return (
    <html lang={locale}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${bricolage.variable} antialiased min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]`}
      >
        <NextIntlClientProvider locale={locale} messages={messages}>
          <header className="sticky top-0 z-20 border-b border-forest/15 bg-sand-200/95 shadow-[0_12px_32px_-12px_rgba(13,43,34,0.45)] backdrop-blur">
            <div className="relative mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
              <Link
                href="/"
                aria-label={t("brand")}
                className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
              >
                <Wordmark className="h-8 w-auto" />
              </Link>

              <nav className="hidden items-center gap-1 text-sm font-medium lg:flex">
                <NavLinks links={navLinks} />
                <div className="ml-3">
                  <LanguageSwitcher
                    currentLocale={locale}
                    ariaLabel={t("languageSwitcherLabel")}
                  />
                </div>
              </nav>

              <div className="flex items-center gap-3 lg:hidden">
                <LanguageSwitcher
                  currentLocale={locale}
                  ariaLabel={t("languageSwitcherLabel")}
                />
                <MobileNav
                  links={mobileNavLinks}
                  openLabel={t("openMenu")}
                  closeLabel={t("closeMenu")}
                />
              </div>
            </div>
          </header>
          <div className="flex-1">{children}</div>
          <Footer />
          <Analytics />
          <SpeedInsights />
          <AnalyticsConsent />
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
