"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import DailyTotalsChartClient from "@/app/dashboard/seo/daily-totals-chart-client";
import { RANGES, summarizeRange, type DailyRow, type Range } from "@/features/seo/daily-range";

type CardProps = {
  label: string;
  value: string;
  change: string | null;
  improved: boolean | null;
  note: string;
};

const Card = ({ label, value, change, improved, note }: CardProps) => (
  <div className="card break-inside-avoid">
    <p className="muted mb-2 text-sm">{label}</p>
    <p className="font-display text-3xl font-semibold tracking-tight text-forest">{value}</p>
    {change !== null && (
      <p className={`mt-1 text-sm font-semibold ${improved === false ? "text-amber-700" : "text-forest"}`}>
        {change}
      </p>
    )}
    <p className="muted text-xs">{note}</p>
  </div>
);

const OverviewClient = ({ rows }: { rows: DailyRow[] }) => {
  const t = useTranslations("seo");
  const locale = useLocale();
  const [range, setRange] = useState<Range>(28);
  const summary = summarizeRange(rows, range);
  if (!summary) return null;

  const { totals, change } = summary;
  const format = (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, options).format(value);
  const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  const percent = { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
  const signed = { signDisplay: "exceptZero" } as const;

  const card = (
    label: string,
    value: number | null,
    valueOptions: Intl.NumberFormatOptions,
    previous: number | null | undefined,
    delta: number | null | undefined,
    describe: (delta: number) => string,
    lowerIsBetter = false,
  ): CardProps => ({
    label,
    value: value === null ? "-" : format(value, valueOptions),
    change: delta === null || delta === undefined ? null : describe(delta),
    improved: !delta ? null : lowerIsBetter ? delta < 0 : delta > 0,
    note:
      range === "all"
        ? t("cards.wholeHistory")
        : previous === undefined
          ? t("cards.noComparison")
          : t("cards.previous", {
              days: range,
              value: previous === null ? "-" : format(previous, valueOptions),
            }),
  });

  const relative = (delta: number) => format(delta, { style: "percent", maximumFractionDigits: 1, ...signed });

  const cards = [
    card(t("cards.impressions"), totals.impressions, {}, change?.previous.impressions, change?.impressions, relative),
    card(t("cards.clicks"), totals.clicks, {}, change?.previous.clicks, change?.clicks, relative),
    card(t("cards.ctr"), totals.ctr, percent, change?.previous.ctr, change?.ctr, (delta) =>
      t("cards.points", { value: format(delta * 100, { maximumFractionDigits: 2, ...signed }) }),
    ),
    card(
      t("cards.position"),
      totals.position,
      oneDecimal,
      change?.previous.position,
      change?.position,
      (delta) => format(delta, { ...oneDecimal, ...signed }),
      true,
    ),
  ];

  return (
    <section className="mb-8">
      <div role="group" aria-label={t("range.label")} className="mb-3 flex flex-wrap gap-2">
        {RANGES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === range}
            onClick={() => setRange(option)}
            className={`rounded-full border border-forest/20 px-4 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest ${
              option === range ? "bg-forest text-cream" : "bg-paper text-forest hover:bg-forest/5"
            }`}>
            {option === "all" ? t("range.all") : t("range.days", { days: option })}
          </button>
        ))}
      </div>
      <p className="muted mb-4 text-sm">
        {t("range.period", {
          start: summary.start,
          end: summary.end,
          withData: summary.rows.length,
          days: range === "all" ? summary.days : range,
        })}
        {range === "all" && ` ${t("range.allNote")}`}
      </p>

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((props) => (
          <Card key={props.label} {...props} />
        ))}
      </div>

      <div className="card space-y-6">
        <h2 className="font-display text-xl font-semibold tracking-tight">{t("chart.title")}</h2>
        <DailyTotalsChartClient
          rows={summary.rows}
          dataKey="impressions"
          label={t("chart.impressions")}
          color="#0d2b22"
          locale={locale}
        />
        <DailyTotalsChartClient
          rows={summary.rows}
          dataKey="clicks"
          label={t("chart.clicks")}
          color="#c27428"
          locale={locale}
        />
      </div>
    </section>
  );
};

export default OverviewClient;
