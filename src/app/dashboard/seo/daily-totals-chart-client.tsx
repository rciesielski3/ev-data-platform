"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { DailyRow } from "@/features/seo/daily-range";

type DailyTotalsChartClientProps = {
  rows: DailyRow[];
  dataKey: "clicks" | "impressions";
  label: string;
  color: string;
  locale: string;
};

const GRID = "rgb(13 43 34 / 0.1)";
const TICK = { fontSize: 12, fill: "rgb(13 43 34 / 0.7)" };

// Recharts keeps the on-screen pixel width when printing, which clips the chart.
const PRINT_FIT =
  "print:[&_.recharts-responsive-container]:!h-auto print:[&_.recharts-responsive-container]:!w-full print:[&_.recharts-responsive-container>div]:!w-full print:[&_.recharts-wrapper]:!h-auto print:[&_.recharts-wrapper]:!w-full print:[&_.recharts-wrapper>svg]:!h-auto print:[&_.recharts-wrapper>svg]:!w-full";

const DailyTotalsChartClient = ({ rows, dataKey, label, color, locale }: DailyTotalsChartClientProps) => {
  const day = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const number = new Intl.NumberFormat(locale);

  return (
    <figure className="break-inside-avoid">
      <figcaption className="mb-1 flex items-center gap-2 text-sm font-semibold text-forest">
        <span aria-hidden className="h-0.5 w-5" style={{ background: color }} />
        {label}
      </figcaption>
      <div className={PRINT_FIT}>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart
            data={rows.map((row) => ({ ...row, time: Date.parse(row.date) }))}
            syncId="daily-totals"
            margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(time) => day.format(time)}
              minTickGap={24}
              tick={TICK}
              stroke={GRID}
              tickLine={false}
            />
            <YAxis
              width={48}
              tickFormatter={(value) => number.format(value)}
              tick={TICK}
              stroke={GRID}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ stroke: GRID }}
              labelFormatter={(time) => new Date(Number(time)).toISOString().slice(0, 10)}
              formatter={(value) => number.format(Number(value))}
              contentStyle={{
                background: "#fbf8f1",
                border: "1px solid rgb(13 43 34 / 0.1)",
                borderRadius: 16,
                fontSize: 13,
              }}
            />
            <Line
              type="linear"
              dataKey={dataKey}
              name={label}
              stroke={color}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
};

export default DailyTotalsChartClient;
