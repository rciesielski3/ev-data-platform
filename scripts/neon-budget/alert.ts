import type { BudgetLevel } from "./level";

export type LevelEmail = { subject: string; text: string };

const LEVELS: readonly BudgetLevel[] = ["normal", "saving", "frozen"];

export const parseLevel = (value: unknown): BudgetLevel | null =>
  LEVELS.find((level) => level === value) ?? null;

export const shouldNotifyLevelChange = (previous: BudgetLevel | null, next: BudgetLevel): boolean =>
  previous === null ? next !== "normal" : previous !== next;

const EFFECT: Record<BudgetLevel, string> = {
  normal: "The site reads live data from the database again.",
  saving: "Station and vehicle detail pages, filtered station lists and the filtered map are served from the bundled snapshot.",
  frozen: "All database-backed pages and APIs are paused and served from the bundled snapshot or return 503.",
};

export const buildLevelEmail = (
  previous: BudgetLevel | null,
  next: BudgetLevel,
  cuHours: number,
  limit: number,
): LevelEmail => ({
  subject: `Neon budget: ${previous ?? "unknown"} -> ${next} (${cuHours} of ${limit} CU-h)`,
  text: [
    `Neon budget level changed from ${previous ?? "unknown"} to ${next}.`,
    `Usage this period: ${cuHours} of ${limit} CU-h.`,
    EFFECT[next],
  ].join("\n"),
});
