import { throwIfBudgetPaused, type BudgetScope } from "@/lib/budget/budget-level";
import { DatabaseBudgetPausedError } from "@/lib/budget/database-budget-paused-error";

export type Loaded<T> = { data: T; problem: null } | { data: null; problem: "paused" | "error" };

export const loadGuarded = async <T>(scope: BudgetScope, read: () => Promise<T>): Promise<Loaded<T>> => {
  try {
    await throwIfBudgetPaused(scope);
    return { data: await read(), problem: null };
  } catch (error) {
    if (error instanceof DatabaseBudgetPausedError) return { data: null, problem: "paused" };
    console.error("[dashboard/seo] read failed:", error);
    return { data: null, problem: "error" };
  }
};
