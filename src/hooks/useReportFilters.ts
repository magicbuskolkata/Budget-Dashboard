import { useEffect, useMemo, useState } from 'react';
import type {
  BudgetDateMeta,
  BudgetRow,
  FilterState,
  FunderProjectMeta,
  ProcessedBudgetRow,
} from '../types/budget';
import {
  computeProcessedRows,
  createDefaultFilterState,
  filterDataset,
  getActiveSelectedMonths,
} from '../utils/budgetEngine';

export function useReportFilters(
  dataset: BudgetRow[],
  monthColumns: string[],
  budgetProjectDateMapping: Map<string, BudgetDateMeta>,
  funderProjectMapping: Map<string, FunderProjectMeta>,
) {
  const [filterState, setFilterState] = useState<FilterState>(() =>
    createDefaultFilterState(monthColumns),
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Keep month bounds valid when dataset / monthColumns reload
  useEffect(() => {
    setFilterState((prev) => {
      if (!monthColumns.length) return createDefaultFilterState([]);
      const hasValidMonths =
        monthColumns.includes(prev.monthFrom) && monthColumns.includes(prev.monthTo);
      if (hasValidMonths) return prev;
      return createDefaultFilterState(monthColumns);
    });
  }, [monthColumns]);

  const resetFilters = () => {
    setFilterState(createDefaultFilterState(monthColumns));
  };

  const activeMonths = useMemo(
    () => getActiveSelectedMonths(monthColumns, filterState.monthFrom, filterState.monthTo),
    [monthColumns, filterState.monthFrom, filterState.monthTo],
  );

  const filteredRows = useMemo(
    () =>
      filterDataset(
        dataset,
        filterState,
        budgetProjectDateMapping,
        funderProjectMapping,
      ),
    [dataset, filterState, budgetProjectDateMapping, funderProjectMapping],
  );

  const processedRows: ProcessedBudgetRow[] = useMemo(
    () => computeProcessedRows(filteredRows, activeMonths),
    [filteredRows, activeMonths],
  );

  return {
    filterState,
    setFilterState,
    resetFilters,
    searchQuery,
    setSearchQuery,
    activeMonths,
    filteredRows,
    processedRows,
  };
}
