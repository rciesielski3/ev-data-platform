"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type DailyTotalPoint = {
  date: string;
  clicks: number;
  impressions: number;
};

type DailyTotalsChartClientProps = {
  points: DailyTotalPoint[];
  labels: {
    clicks: string;
    impressions: string;
  };
};

const FOREST = "#0d2b22";
const AMBER = "#c27428";
const GRID = "rgb(13 43 34 / 0.1)";
const TICK = { fontSize: 12, fill: "rgb(13 43 34 / 0.7)" };

const formatDay = (time: number) => new Date(time).toISOString().slice(0, 10);

const DailyTotalsChartClient = ({ points, labels }: DailyTotalsChartClientProps) => (
  <ResponsiveContainer width="100%" height={320}>
    <LineChart
      data={points.map((point) => ({ ...point, time: Date.parse(point.date) }))}
      margin={{ top: 8, right: 0, left: 0, bottom: 8 }}>
      <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
      <XAxis
        dataKey="time"
        type="number"
        scale="time"
        domain={["dataMin", "dataMax"]}
        tickFormatter={formatDay}
        tick={TICK}
        stroke={GRID}
        tickLine={false}
      />
      <YAxis yAxisId="clicks" tick={TICK} stroke={GRID} tickLine={false} allowDecimals={false} />
      <YAxis
        yAxisId="impressions"
        orientation="right"
        tick={TICK}
        stroke={GRID}
        tickLine={false}
        allowDecimals={false}
      />
      <Tooltip
        cursor={{ stroke: GRID }}
        labelFormatter={(time) => formatDay(Number(time))}
        contentStyle={{
          background: "#fbf8f1",
          border: "1px solid rgb(13 43 34 / 0.1)",
          borderRadius: 16,
          color: FOREST,
          fontSize: 13,
        }}
      />
      <Legend
        wrapperStyle={{ fontSize: 13 }}
        formatter={(value: string) => <span style={{ color: FOREST }}>{value}</span>}
      />
      <Line yAxisId="clicks" type="monotone" dataKey="clicks" name={labels.clicks} stroke={AMBER} strokeWidth={2.5} dot={false} />
      <Line yAxisId="impressions" type="monotone" dataKey="impressions" name={labels.impressions} stroke={FOREST} strokeWidth={2} dot={false} />
    </LineChart>
  </ResponsiveContainer>
);

export default DailyTotalsChartClient;
