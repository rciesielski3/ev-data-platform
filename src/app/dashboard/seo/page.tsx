import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DataSection, type Column } from "@/app/dashboard/seo/data-section";
import { loadGuarded, type Loaded } from "@/app/dashboard/seo/load";
import OverviewClient from "@/app/dashboard/seo/overview-client";
import type { DailyRow } from "@/features/seo/daily-range";
import {
  comparisonDate,
  findLosingRank,
  rankLatestKeywords,
  RANK_DROP_THRESHOLD,
  RANK_MIN_IMPRESSIONS,
  type KeywordSnapshot,
} from "@/features/seo/keywords";
import {
  findCompetingPages,
  findLowCtrPages,
  findNearPageOne,
  LOW_CTR,
  NEAR_PAGE_ONE,
  summarizePages,
  summarizePageTypes,
} from "@/features/seo/pages";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const ROW_LIMIT = 20;
// Matches the rowLimit of the page-query sync.
const PAGE_QUERY_SYNC_LIMIT = 5000;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seo.dashboard");

  return {
    title: t("title"),
    description: t("description"),
    robots: { index: false, follow: false },
  };
}

const readDailyTotals = async (siteUrl: string): Promise<DailyRow[]> => {
  const since = new Date(Date.now() - 480 * 24 * 60 * 60 * 1000);
  const rows = await prisma.gscDailyTotal.findMany({
    where: { siteUrl, date: { gte: since } },
    select: { date: true, clicks: true, impressions: true, position: true },
    orderBy: { date: "asc" },
  });

  return rows.map(({ date, ...metrics }) => ({ date: date.toISOString().slice(0, 10), ...metrics }));
};

// Keyword rows are never deleted, so only snapshots tell which queries the latest sync returned.
const readKeywords = async (siteUrl: string) => {
  const latest = await prisma.gscSnapshot.findFirst({
    where: { keyword: { siteUrl } },
    orderBy: { date: "desc" },
    select: { date: true },
  });
  if (!latest) return null;

  const [rows, metrics] = await Promise.all([
    prisma.gscSnapshot.findMany({
      where: { date: { in: [latest.date, comparisonDate(latest.date)] }, keyword: { siteUrl } },
      select: {
        date: true,
        position: true,
        clicks: true,
        impressions: true,
        ctr: true,
        keyword: { select: { query: true } },
      },
    }),
    prisma.gscMetrics.findUnique({ where: { siteUrl }, select: { lastCalculated: true } }),
  ]);
  const snapshots: KeywordSnapshot[] = rows.map(({ keyword, ...row }) => ({ query: keyword.query, ...row }));

  return {
    date: latest.date,
    snapshots,
    // The sync writes this only after every query has been saved.
    incomplete: !metrics || metrics.lastCalculated < latest.date,
  };
};

const readPageQueries = (siteUrl: string) =>
  prisma.gscPageQuery.findMany({
    where: { siteUrl },
    select: { page: true, query: true, clicks: true, impressions: true, position: true },
  });

const PageLink = ({ url }: { url: string }) => {
  const { pathname, search } = new URL(url, "https://evsource.pl");
  return (
    <a href={url} className="break-all underline decoration-forest/30 hover:decoration-forest">
      {pathname + search}
    </a>
  );
};

export default async function SEODashboardPage() {
  const t = await getTranslations("seo");
  const locale = await getLocale();
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;

  const [daily, keywords, pageQueries] = siteUrl
    ? await Promise.all([
        loadGuarded("all", () => readDailyTotals(siteUrl)),
        loadGuarded("detail", () => readKeywords(siteUrl)),
        loadGuarded("detail", () => readPageQueries(siteUrl)),
      ])
    : [null, null, null];

  const integer = new Intl.NumberFormat(locale);
  const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });

  const emptyMessage = (result: Loaded<unknown> | null) =>
    t(`status.${result ? (result.problem ?? "empty") : "notConfigured"}`);

  const latestDay = daily?.data?.[daily.data.length - 1]?.date;

  const sync = keywords?.data;
  const ranked = sync ? rankLatestKeywords(sync.snapshots, sync.date) : [];
  const losing = sync ? findLosingRank(sync.snapshots, sync.date).slice(0, ROW_LIMIT) : [];
  const syncDate = sync?.date.toISOString().slice(0, 10);
  // Without a sync on the comparison day, an empty table would read as "nothing dropped".
  const hasBaseline = sync?.snapshots.some(({ date }) => date < sync.date) ?? false;
  const keywordNotes = sync
    ? [
        t("keywords.window", { date: syncDate! }),
        t("keywords.count", { shown: Math.min(ROW_LIMIT, ranked.length), total: ranked.length }),
        ...(sync.incomplete ? [t("keywords.incomplete")] : []),
      ]
    : [];

  const rows = pageQueries?.data ?? [];
  const pageNotes = [
    t("pageData.window"),
    ...(rows.length >= PAGE_QUERY_SYNC_LIMIT ? [t("pageData.truncated", { limit: PAGE_QUERY_SYNC_LIMIT })] : []),
  ];
  const pageEmpty = (filtered: string) => (rows.length > 0 ? filtered : emptyMessage(pageQueries));

  const column = (key: string, numeric = false): Column => ({ label: t(`columns.${key}`), numeric });
  const metricColumns = [column("position", true), column("clicks", true), column("impressions", true)];
  const metricCells = (row: { position: number; clicks: number; impressions: number }) => [
    decimal.format(row.position),
    integer.format(row.clicks),
    integer.format(row.impressions),
  ];

  return (
    <div className="pb-20 pt-10">
      <div className="page-shell">
        <h1 className="font-display mb-2 text-3xl font-semibold tracking-tight text-forest">{t("dashboard.title")}</h1>
        <p className="muted">{t("dashboard.description")}</p>
        {latestDay && <p className="mt-2 font-semibold text-forest">{t("dashboard.dataThrough", { date: latestDay })}</p>}
        <p className="muted mb-6 mt-2 text-sm">{t("dashboard.sampling")}</p>

        {daily?.data && daily.data.length > 0 ? (
          <OverviewClient rows={daily.data} />
        ) : (
          <p className="card mb-8">{emptyMessage(daily)}</p>
        )}

        <DataSection
          title={t("nearPageOne.title")}
          notes={[t("nearPageOne.hint", NEAR_PAGE_ONE), ...pageNotes]}
          columns={[column("query"), column("page"), ...metricColumns]}
          rows={findNearPageOne(rows)
            .slice(0, ROW_LIMIT)
            .map((row) => ({
              key: `${row.page} ${row.query}`,
              cells: [row.query, <PageLink key="page" url={row.page} />, ...metricCells(row)],
            }))}
          emptyMessage={pageEmpty(t("nearPageOne.none"))}
        />

        <DataSection
          title={t("lowCtr.title")}
          notes={[
            t("lowCtr.hint", {
              maxPosition: LOW_CTR.maxPosition,
              minImpressions: LOW_CTR.minImpressions,
              maxCtr: percent.format(LOW_CTR.maxCtr),
            }),
            ...pageNotes,
          ]}
          columns={[column("page"), column("topQuery"), ...metricColumns, column("ctr", true)]}
          rows={findLowCtrPages(rows)
            .slice(0, ROW_LIMIT)
            .map((row) => ({
              key: row.page,
              cells: [
                <PageLink key="page" url={row.page} />,
                row.topQuery,
                ...metricCells(row),
                percent.format(row.clicks / row.impressions),
              ],
            }))}
          emptyMessage={pageEmpty(t("lowCtr.none"))}
        />

        <DataSection
          title={t("pageTypes.title")}
          notes={[t("pageTypes.hint"), ...pageNotes]}
          columns={[column("pageType"), column("pageCount", true), ...metricColumns]}
          rows={summarizePageTypes(rows).map((row) => ({
            key: row.type,
            cells: [t(`pageTypes.types.${row.type}`), integer.format(row.pages), ...metricCells(row)],
          }))}
          emptyMessage={emptyMessage(pageQueries)}
        />

        <DataSection
          title={t("keywords.title")}
          notes={keywordNotes}
          columns={[column("query"), ...metricColumns, column("ctr", true)]}
          rows={ranked.slice(0, ROW_LIMIT).map((row) => ({
            key: row.query,
            cells: [row.query, ...metricCells(row), percent.format(row.ctr)],
          }))}
          emptyMessage={emptyMessage(keywords)}
        />

        <DataSection
          title={t("losing.title")}
          notes={
            sync
              ? [
                  t("losing.hint", {
                    date: syncDate!,
                    previous: comparisonDate(sync.date).toISOString().slice(0, 10),
                    drop: RANK_DROP_THRESHOLD,
                    minImpressions: RANK_MIN_IMPRESSIONS,
                  }),
                ]
              : []
          }
          columns={[
            column("query"),
            column("previousPosition", true),
            column("position", true),
            column("drop", true),
            column("impressions", true),
          ]}
          rows={losing.map((row) => ({
            key: row.query,
            cells: [
              row.query,
              decimal.format(row.previousPosition),
              decimal.format(row.position),
              decimal.format(row.drop),
              integer.format(row.impressions),
            ],
          }))}
          emptyMessage={
            !sync
              ? emptyMessage(keywords)
              : hasBaseline
                ? t("losing.none")
                : t("losing.noBaseline", { previous: comparisonDate(sync.date).toISOString().slice(0, 10) })
          }
        />

        <DataSection
          title={t("pages.title")}
          notes={pageNotes}
          columns={[column("page"), column("topQuery"), ...metricColumns]}
          rows={summarizePages(rows)
            .slice(0, ROW_LIMIT)
            .map((row) => ({
              key: row.page,
              cells: [<PageLink key="page" url={row.page} />, row.topQuery, ...metricCells(row)],
            }))}
          emptyMessage={emptyMessage(pageQueries)}
        />

        <DataSection
          title={t("competing.title")}
          notes={[t("competing.hint"), ...pageNotes]}
          columns={[column("query"), column("pages")]}
          rows={findCompetingPages(rows)
            .slice(0, ROW_LIMIT)
            .map((row) => ({
              key: row.query,
              cells: [
                row.query,
                <ul key="pages">
                  {row.pages.map((page) => (
                    <li key={page}>
                      <PageLink url={page} />
                    </li>
                  ))}
                </ul>,
              ],
            }))}
          emptyMessage={pageEmpty(t("competing.none"))}
        />
      </div>
    </div>
  );
}
