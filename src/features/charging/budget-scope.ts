import type { BudgetScope } from "@/lib/budget/budget-level";

import { findExactProvince, type StationSearchFilters } from "./station-search";
import type { StationMapFilters } from "./station-map";

export const isFilteredStationsView = (filters: StationSearchFilters): boolean =>
  Boolean(
    filters.q ||
      filters.connector ||
      filters.minPowerKw ||
      filters.operator ||
      filters.location,
  ) || filters.page > 1;

export const stationsBudgetScope = (filters: StationSearchFilters): BudgetScope => {
  const snapshotCanAnswer = !filters.location || Boolean(findExactProvince(filters.location));
  return isFilteredStationsView(filters) && snapshotCanAnswer ? "filtered" : "all";
};

export const mapBudgetScope = (filters: StationMapFilters): BudgetScope =>
  filters.province || filters.connector || filters.minPowerKw ? "filtered" : "all";
