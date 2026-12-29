import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import Card from "@/components/ui/Card";
import Notice from "@/components/ui/Notice";
import PageHeader from "@/components/ui/PageHeader";
import { TrendsHero } from "@/components/ui/TrendsHero";
import { buildTrendPoints } from "@/features/trends/trend-series";
import { getTrendSnapshots, getLatestSnapshot } from "@/lib/snapshots/get-snapshots";
import { formatUtcDateKey, toUtcMidnight } from "@/lib/snapshots/snapshot-date";
import { OG_IMAGE_PATH } from "@/lib/config/site";

import TrendsChartClient from "@/app/trends/trends-chart-client";

export const revalidate = 300;

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("trends");
  const ogTitle = t("og_title");
  const ogDescription = t("og_description");

  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: "/trends" },
    openGraph: {
      type: "website",
      url: "/trends",
      title: ogTitle,
      description: ogDescription,
      siteName: "evsource.pl",
      images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630, alt: ogTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [OG_IMAGE_PATH],
    },
  };
};

const RANGE_DAYS = { "30": 30, "90": 90, all: null } as const;
const RANGE_LABELS = { "30": "range30d", "90": "range90d", all: "rangeAll" } as const;
const RANGE_CHIP =
  "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

type RangeKey = keyof typeof RANGE_DAYS;

const isRangeKey = (value: string | undefined): value is RangeKey =>
  value === "30" || value === "90" || value === "all";

const getTrendPointsForRange = async (rangeDays: number | null) => {
  const now = new Date();
  const from =
    rangeDays === null
      ? null
      : toUtcMidnight(new Date(now.getTime() - rangeDays * 24 * 60 * 60 * 1000));

  const snapshots = await getTrendSnapshots({ from, to: toUtcMidnight(now) });

  return buildTrendPoints(
    snapshots.map(({ snapshotDate, ...totals }) => ({
      date: formatUtcDateKey(snapshotDate),
      ...totals,
    })),
  );
};

const getTrendMetrics = async () => {
  const snapshot = await getLatestSnapshot();

  return {
    totalStations: snapshot?.totalStationCount ?? 0,
    totalHpcStations: snapshot?.totalHpcStationCount ?? 0,
    totalConnectors: snapshot?.totalConnectorCount ?? 0,
  };
};

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range } = await searchParams;
  const activeRange: RangeKey = isRangeKey(range) ? range : "90";

  const t = await getTranslations("trends");
  const tCommon = await getTranslations("common");

  let points: Awaited<ReturnType<typeof getTrendPointsForRange>> | null = null;
  let errorMessage: string | null = null;

  try {
    points = await getTrendPointsForRange(RANGE_DAYS[activeRange]);
  } catch (error) {
    console.error("Failed to load snapshots:", error);
    errorMessage = t("setupRequiredMessage");
  }

  const isEmpty = points !== null && points.length === 0;
  const metrics = await getTrendMetrics();

  return (
    <main className="page-shell pb-20 pt-12 sm:pt-16">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link
            href="/insights"
            className="text-sm font-medium text-forest underline decoration-forest/30 underline-offset-4 transition-colors hover:decoration-forest focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            {t("viewInsightsLink")}
          </Link>
        }
      />

      {errorMessage !== null ? (
        <Notice title={tCommon("setupRequiredTitle")} tone="warning">
          <p>{errorMessage}</p>
        </Notice>
      ) : isEmpty || points === null ? (
        <Notice title={t("emptyTitle")}>
          <p className="muted mx-auto mt-2 max-w-2xl">{t("emptyBody")}</p>
        </Notice>
      ) : (
        <>
          <Card as="section" className="mb-8 border-forest/10 bg-forest/5 text-forest">
            <h2 className="mb-2 font-display text-lg font-semibold tracking-tight">{t("infrastructureTitle")}</h2>
            <p>{t("infrastructureDescription")}</p>
          </Card>

          <TrendsHero
            totalStations={metrics.totalStations}
            totalHpcStations={metrics.totalHpcStations}
            totalConnectors={metrics.totalConnectors}
          />

          <section>
            <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-forest">{t("chartTitle")}</h2>
                <p className="muted mt-1 text-sm">{t("chartSubtitle")}</p>
              </div>
              <div className="flex gap-2">
                {(["30", "90", "all"] as const).map((key) => (
                  <Link
                    key={key}
                    href={`/trends?range=${key}`}
                    className={`${RANGE_CHIP} ${activeRange === key ? "bg-forest text-cream" : "bg-forest/5 text-forest hover:bg-forest/10"}`}
                  >
                    {t(RANGE_LABELS[key])}
                  </Link>
                ))}
              </div>
            </div>
            <div className="card p-4 sm:p-6">
              <TrendsChartClient
                points={points}
                labels={{
                  totalStationCount: t("totalStationCountLabel"),
                  totalHpcStationCount: t("totalHpcStationCountLabel"),
                  totalConnectorCount: t("totalConnectorCountLabel"),
                }}
              />
            </div>
          </section>
        </>
      )}
    </main>
  );
}
