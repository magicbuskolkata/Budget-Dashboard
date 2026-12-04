import React, { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import type { BudgetDateMeta, BudgetRow, FilterState, FilterStateProp } from '../types/budget';
import {
  FILTER_FIELD_MAP,
  applyFilterChangeWithCascade,
  formatMonthYear,
  getCascadingFilterOptions,
  parseDDMMYY,
} from '../utils/budgetEngine';
import { MultiSelectDropdown } from './MultiSelectDropdown';

interface FilterPanelProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  filterState: FilterState;
  onChange: (nextState: FilterState) => void;
  onReset: () => void;
  title?: string;
  compact?: boolean;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  filterState,
  onChange,
  onReset,
  title = 'Smart Filters',
  compact = false,
}) => {
  const cascadeOptions = useMemo(
    () => getCascadingFilterOptions(dataset, filterState),
    [dataset, filterState],
  );

  const monthOptions = useMemo(
    () =>
      monthColumns.map((m) => ({
        value: m,
        label: formatMonthYear(parseDDMMYY(m)) || m,
      })),
    [monthColumns],
  );

  const handleFieldChange = (field: keyof FilterState, value: string | string[]) => {
    const next = applyFilterChangeWithCascade(
      dataset,
      filterState,
      field,
      value,
      monthColumns,
      budgetProjectDateMapping,
    );
    onChange(next);
  };

  return (
    <div className="mb-filter-panel">
      <div className="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
        <div className="fw-bold text-primary d-flex align-items-center gap-2" style={{ fontSize: '0.84rem' }}>
          <span>{title}</span>
        </div>
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1 py-1 px-2"
          style={{ fontSize: '0.73rem' }}
          onClick={onReset}
        >
          <RotateCcw size={12} />
          <span>Reset Filters</span>
        </button>
      </div>

      <div className={`row g-2 ${compact ? 'row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-xl-5' : 'row-cols-1 row-cols-sm-2 row-cols-lg-5'}`}>
        <div className="col">
          <label className="form-label mb-1 fw-semibold text-secondary" style={{ fontSize: '0.72rem' }}>
            Month From
          </label>
          <select
            className="form-select form-select-sm"
            style={{ fontSize: '0.78rem' }}
            value={filterState.monthFrom}
            onChange={(e) => handleFieldChange('monthFrom', e.target.value)}
          >
            {monthOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="col">
          <label className="form-label mb-1 fw-semibold text-secondary" style={{ fontSize: '0.72rem' }}>
            Month To
          </label>
          <select
            className="form-select form-select-sm"
            style={{ fontSize: '0.78rem' }}
            value={filterState.monthTo}
            onChange={(e) => handleFieldChange('monthTo', e.target.value)}
          >
            {monthOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {FILTER_FIELD_MAP.map((field) => (
          <div className="col" key={field.prop}>
            <MultiSelectDropdown
              label={field.label}
              options={cascadeOptions[field.prop as FilterStateProp] || []}
              selected={filterState[field.prop]}
              onChange={(vals) => handleFieldChange(field.prop, vals)}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
