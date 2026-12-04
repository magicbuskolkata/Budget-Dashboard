import React, { useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Filter,
  Mail,
  Printer,
  RotateCcw,
  Search,
  Sheet,
  X,
} from 'lucide-react';
import type { BudgetDateMeta, BudgetRow, FilterState } from '../types/budget';
import { countActiveFilterSelections } from '../utils/budgetEngine';
import { FilterPanel } from './FilterPanel';

interface ReportToolbarProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  filterState: FilterState;
  onFilterChange: (nextState: FilterState) => void;
  onFilterReset: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  onExportExcel?: () => void;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  onPrint?: () => void;
  onExportEmail?: () => void;
  extraControls?: React.ReactNode;
  reportTitle?: string;
}

export const ReportToolbar: React.FC<ReportToolbarProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  filterState,
  onFilterChange,
  onFilterReset,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Global search across all report fields...',
  onExportExcel,
  onExportCsv,
  onExportPdf,
  onPrint,
  onExportEmail,
  extraControls,
  reportTitle = 'Report Filters',
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeCount = countActiveFilterSelections(filterState, monthColumns);

  return (
    <div className="mb-report-toolbar-wrap mb-3">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 bg-white border rounded-3 p-2 shadow-xs">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="btn-group btn-group-sm" role="group" aria-label="Export options">
            {onExportExcel && (
              <button
                type="button"
                className="btn btn-outline-success d-inline-flex align-items-center gap-1"
                onClick={onExportExcel}
              >
                <FileSpreadsheet size={14} />
                <span>Excel</span>
              </button>
            )}
            {onExportCsv && (
              <button
                type="button"
                className="btn btn-outline-primary d-inline-flex align-items-center gap-1"
                onClick={onExportCsv}
              >
                <Sheet size={14} />
                <span>CSV</span>
              </button>
            )}
            {onExportPdf && (
              <button
                type="button"
                className="btn btn-outline-danger d-inline-flex align-items-center gap-1"
                onClick={onExportPdf}
              >
                <FileText size={14} />
                <span>PDF</span>
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                className="btn mb-btn-print d-inline-flex align-items-center gap-1"
                onClick={onPrint}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
            )}
            {onExportEmail && (
              <button
                type="button"
                className="btn btn-outline-dark d-inline-flex align-items-center gap-1"
                onClick={onExportEmail}
              >
                <Mail size={14} />
                <span>Email</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
              filtersOpen ? 'btn-primary' : 'btn-outline-primary'
            }`}
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
          >
            <Filter size={14} />
            <span>{filtersOpen ? 'Hide Report Filters' : 'Report Filters'}</span>
            {activeCount > 0 && (
              <span className="badge rounded-pill bg-white text-primary ms-1">{activeCount}</span>
            )}
          </button>

          {activeCount > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-link text-danger text-decoration-none p-1 d-inline-flex align-items-center gap-1"
              onClick={onFilterReset}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}

          {extraControls}
        </div>

        <div className="input-group input-group-sm" style={{ maxWidth: '320px', minWidth: '220px' }}>
          <span className="input-group-text bg-light border-end-0">
            <Search size={14} className="text-muted" />
          </span>
          <input
            type="text"
            className="form-control border-start-0"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Global report search"
          />
          {searchQuery && (
            <button
              type="button"
              className="btn btn-outline-secondary border-start-0"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {filtersOpen && (
        <div className="bg-white border rounded-3 p-3 mt-2 shadow-sm">
          <FilterPanel
            dataset={dataset}
            monthColumns={monthColumns}
            budgetProjectDateMapping={budgetProjectDateMapping}
            filterState={filterState}
            onChange={onFilterChange}
            onReset={onFilterReset}
            title={reportTitle}
            compact
          />
        </div>
      )}
    </div>
  );
};
