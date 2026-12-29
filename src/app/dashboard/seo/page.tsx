import { Metadata } from "next";
import { prisma } from "@/lib/db/prisma";
import { getTranslations } from "next-intl/server";
import {
  formatMetric,
  calculateCtrPercentage,
  calculateKeywordPreviousPosition,
  findUnderperformers,
  KeywordWithPrevious,
} from "@/features/seo/metrics";
import { findCompetingPages, summarizePages } from "@/features/seo/pages";
import { throwIfBudgetPaused } from "@/lib/budget/budget-level";
import { GscKeyword, GscSnapshot, GscMetrics } from "@prisma/client";

import DailyTotalsChartClient, {
  type DailyTotalPoint,
} from "@/app/dashboard/seo/daily-totals-chart-client";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seo.dashboard");

  return {
    title: t("title"),
    description: t("description"),
    robots: { index: false, follow: false },
  };
}

type KeywordWithSnapshots = GscKeyword & { snapshots: GscSnapshot[] };

async function fetchKeywordsWithSnapshots(): Promise<KeywordWithSnapshots[]> {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const keywords = await prisma.gscKeyword.findMany({
    include: {
      snapshots: {
        where: {
          date: {
            gte: thirtyDaysAgo,
          },
        },
        orderBy: {
          date: "asc",
        },
      },
    },
    orderBy: {
      currentClicks: "desc",
    },
  });

  return keywords as KeywordWithSnapshots[];
}

async function enrichKeywordsWithTrends(
  keywords: KeywordWithSnapshots[]
): Promise<KeywordWithPrevious[]> {
  return Promise.all(
    keywords.map(async (keyword) => {
      const previousPosition = calculateKeywordPreviousPosition(keyword.snapshots);
      return {
        ...keyword,
        previousPosition,
      } as KeywordWithPrevious;
    })
  );
}

async function fetchMetrics() {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) return null;
  return prisma.gscMetrics.findUnique({ where: { siteUrl } });
}

const fetchDailyTotals = async (): Promise<DailyTotalPoint[]> => {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) return [];
  const since = new Date(Date.now() - 480 * 24 * 60 * 60 * 1000);
  const rows = await prisma.gscDailyTotal.findMany({
    where: { siteUrl, date: { gte: since } },
    select: { date: true, clicks: true, impressions: true },
    orderBy: { date: "asc" },
  });

  return rows.map(({ date, clicks, impressions }) => ({
    date: date.toISOString().slice(0, 10),
    clicks,
    impressions,
  }));
};

const fetchPageQueries = async () => {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) return [];
  await throwIfBudgetPaused("detail");
  return prisma.gscPageQuery.findMany({
    where: { siteUrl },
    select: { page: true, query: true, clicks: true, impressions: true, position: true },
  });
};

export default async function SEODashboardPage() {
  const t = await getTranslations("seo");

  let keywords: KeywordWithPrevious[] = [];
  let metrics: GscMetrics | null = null;

  try {
    const rawKeywords = await fetchKeywordsWithSnapshots();
    keywords = await enrichKeywordsWithTrends(rawKeywords);
    metrics = await fetchMetrics();
  } catch (error) {
    console.error("Failed to fetch data:", error);
  }

  let dailyTotals: DailyTotalPoint[] = [];

  try {
    dailyTotals = await fetchDailyTotals();
  } catch (error) {
    console.error("Failed to fetch daily totals:", error);
  }

  let pageQueries: Awaited<ReturnType<typeof fetchPageQueries>> = [];

  try {
    pageQueries = await fetchPageQueries();
  } catch (error) {
    console.error("Failed to fetch page queries:", error);
  }

  const pages = summarizePages(pageQueries).slice(0, 20);
  const competingPages = findCompetingPages(pageQueries).slice(0, 20);
  const summary = metrics || { totalKeywords: 0, avgImpressions: 0, avgClicks: 0, avgCtr: 0 };
  const topPerformers = keywords.slice(0, 10);
  const underperformers = findUnderperformers(keywords, 5);

  return (
    <div className="pb-20 pt-10">
      <div className="page-shell">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-forest mb-2">{t("dashboard.title")}</h1>
        <p className="muted mb-8">{t("dashboard.description")}</p>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <SummaryCard
            label={t("summary.keywords")}
            value={summary.totalKeywords.toString()}
          />
          <SummaryCard
            label={t("summary.impressions")}
            value={formatMetric(summary.avgImpressions)}
          />
          <SummaryCard
            label={t("summary.clicks")}
            value={formatMetric(summary.avgClicks)}
          />
          <SummaryCard
            label={t("summary.ctr")}
            value={calculateCtrPercentage(summary.avgCtr)}
          />
        </div>

        <div className="card mb-8">
          <h2 className="font-display text-xl font-semibold tracking-tight mb-4">{t("dailyTotals.title")}</h2>
          {dailyTotals.length > 0 ? (
            <DailyTotalsChartClient
              points={dailyTotals}
              labels={{
                clicks: t("dailyTotals.clicks"),
                impressions: t("dailyTotals.impressions"),
              }}
            />
          ) : (
            <p className="muted">{t("dailyTotals.empty")}</p>
          )}
        </div>

        {/* Top Performers */}
        <div className="card mb-8">
          <h2 className="font-display text-xl font-semibold tracking-tight mb-4">{t("topKeywords.title")}</h2>
          {topPerformers.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-forest/20 text-xs uppercase tracking-wider text-forest/70">
                  <tr>
                    <th className="text-left py-2 px-4">Keyword</th>
                    <th className="text-right py-2 px-4">Position</th>
                    <th className="text-right py-2 px-4">Clicks</th>
                    <th className="text-right py-2 px-4">Impressions</th>
                    <th className="text-right py-2 px-4">CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {topPerformers.map((keyword) => (
                    <tr key={keyword.id} className="border-b border-forest/10 hover:bg-forest/5">
                      <td className="py-3 px-4">{keyword.query}</td>
                      <td className="text-right py-3 px-4">
                        {keyword.currentPosition.toFixed(1)}
                      </td>
                      <td className="text-right py-3 px-4">
                        {keyword.currentClicks}
                      </td>
                      <td className="text-right py-3 px-4">
                        {keyword.currentImpressions}
                      </td>
                      <td className="text-right py-3 px-4">
                        {calculateCtrPercentage(keyword.currentCtr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">No keyword data available yet.</p>
          )}
        </div>

        {/* Underperformers */}
        {underperformers.length > 0 && (
          <div className="card bg-sun/15 border-sun/40 mb-8">
            <h2 className="text-xl font-bold mb-4 text-forest">
              {t("underperformers.title")}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-forest/20 text-xs uppercase tracking-wider text-forest/70">
                  <tr>
                    <th className="text-left py-2 px-4">Keyword</th>
                    <th className="text-right py-2 px-4">Current Position</th>
                    <th className="text-right py-2 px-4">Previous Position</th>
                    <th className="text-right py-2 px-4">Position Drop</th>
                    <th className="text-right py-2 px-4">Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {underperformers.map((keyword) => (
                    <tr key={keyword.id} className="border-b border-forest/10">
                      <td className="py-3 px-4 font-medium">
                        {keyword.query}
                      </td>
                      <td className="text-right py-3 px-4">
                        {keyword.currentPosition.toFixed(1)}
                      </td>
                      <td className="text-right py-3 px-4">
                        {keyword.previousPosition?.toFixed(1) || "-"}
                      </td>
                      <td className="text-right py-3 px-4 text-forest font-semibold">
                        +
                        {(
                          keyword.currentPosition - keyword.previousPosition!
                        ).toFixed(1)}
                      </td>
                      <td className="text-right py-3 px-4">
                        {keyword.currentClicks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted mt-4">
              {t("underperformers.recommendation")}
            </p>
          </div>
        )}

        <div className="card mb-8">
          <h2 className="font-display text-xl font-semibold tracking-tight mb-4">{t("pages.title")}</h2>
          {pages.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-forest/20 text-xs uppercase tracking-wider text-forest/70">
                  <tr>
                    <th className="text-left py-2 px-4">{t("pages.page")}</th>
                    <th className="text-left py-2 px-4">{t("pages.topQuery")}</th>
                    <th className="text-right py-2 px-4">{t("pages.position")}</th>
                    <th className="text-right py-2 px-4">{t("pages.clicks")}</th>
                    <th className="text-right py-2 px-4">{t("pages.impressions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pages.map((row) => (
                    <tr key={row.page} className="border-b border-forest/10 hover:bg-forest/5">
                      <td className="py-3 px-4 break-all">{row.page}</td>
                      <td className="py-3 px-4">{row.topQuery}</td>
                      <td className="text-right py-3 px-4">{row.position.toFixed(1)}</td>
                      <td className="text-right py-3 px-4">{row.clicks}</td>
                      <td className="text-right py-3 px-4">{row.impressions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">{t("pages.empty")}</p>
          )}
        </div>

        <div className="card mb-8">
          <h2 className="font-display text-xl font-semibold tracking-tight mb-4">{t("competingPages.title")}</h2>
          {competingPages.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-forest/20 text-xs uppercase tracking-wider text-forest/70">
                  <tr>
                    <th className="text-left py-2 px-4">{t("competingPages.query")}</th>
                    <th className="text-left py-2 px-4">{t("competingPages.pages")}</th>
                  </tr>
                </thead>
                <tbody>
                  {competingPages.map((row) => (
                    <tr key={row.query} className="border-b border-forest/10 align-top">
                      <td className="py-3 px-4">{row.query}</td>
                      <td className="py-3 px-4">
                        <ul>
                          {row.pages.map((page) => (
                            <li key={page} className="break-all">{page}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">{t("competingPages.empty")}</p>
          )}
        </div>

        {/* Recommendations */}
        <div className="card bg-forest/5">
          <h2 className="text-xl font-bold mb-4 text-forest">
            Recommendations
          </h2>
          <ul className="space-y-2 text-sm">
            <li>
              ✓ Focus on improving underperforming keywords with position drops
              greater than 5 spots
            </li>
            <li>✓ Optimize top-performing keywords to reach position 1-3</li>
            <li>
              ✓ Create content for high-impression, low-click keywords (CTR
              improvement)
            </li>
            <li>
              ✓ Monitor keyword trends weekly to catch ranking changes early
            </li>
            <li>
              ✓ Build backlinks for keywords targeting position 4-10 to improve
              ranking
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="card">
      <p className="muted text-sm mb-2">{label}</p>
      <p className="font-display text-3xl font-semibold tracking-tight text-forest">{value}</p>
    </div>
  );
}
