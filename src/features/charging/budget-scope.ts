import type { BudgetScope } from "@/lib/budget/budget-level";

import type { StationMapFilters } from "./station-map";
import type { StationSearchFilters } from "./station-search";

export const isHeavyStationsRequest = (filters: StationSearchFilters): boolean =>
  Boolean(
    filters.q ||
      filters.location ||
      filters.operator ||
      filters.connector ||
      filters.minPowerKw ||
      filters.page > 1,
  );

export const isHeavyMapRequest = (filters: StationMapFilters): boolean =>
  Boolean(filters.province || filters.connector || filters.minPowerKw);

export const budgetScopeFor = (heavy: boolean): BudgetScope => (heavy ? "filtered" : "all");
