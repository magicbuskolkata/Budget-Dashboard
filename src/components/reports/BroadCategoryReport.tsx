import React, { useMemo, useState } from 'react';
import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import {
  formatINR,
  formatPct1,
  normalizeCategoryId,
  rowMatchesGlobalSearch,
} from '../../utils/budgetEngine';
import {
  downloadRowsToCsv,
  downloadRowsToExcel,
  downloadRowsToPdf,
  type EmailPayload,
} from '../../utils/exportUtils';
import { useReportFilters } from '../../hooks/useReportFilters';
import { ReportToolbar } from '../ReportToolbar';

interface BroadCategoryReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

export const BroadCategoryReport: React.FC<BroadCategoryReportProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  funderProjectMapping,
  onEmailExport,
}) => {
  const {
    filterState,
    setFilterState,
    resetFilters,
    searchQuery,
    setSearchQuery,
    processedRows,
  } = useReportFilters(dataset, monthColumns, budgetProjectDateMapping, funderProjectMapping);

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [allExpanded, setAllExpanded] = useState(false);

  const mappedRows = useMemo(() => {
    return processedRows
      .map((r) => ({
        Region: r.Region,
        'Funder ID': r['Funder ID'],
        'Project ID': r['Project Id'],
        'Project Name': r['Project Name'],
        'Program Type': r['Program Type'] || '',
        'Category Id': normalizeCategoryId(r['Category Id']),
        'Budget Line': r['Budget Line'],
        'Annual Budget': Number(r.AnnualBudgetCalc) || 0,
        'Annual Actual': Number(r.ActualTotalCalc) || 0,
        'Annual Variance': Number(r.VarianceAnnual) || 0,
        'Utilization %': Number(r.UtilizationAnnual) || 0,
        'Open PO (Pipeline expenditure)': Number(r.OpenPOVal) || 0,
        'Broad Category': String(r['Broad Category'] || 'Unassigned Category').trim() || 'Unassigned Category',
      }))
      .filter((r) => rowMatchesGlobalSearch(r, searchQuery))
      .sort((a, b) => {
        const bc = a['Broad Category'].localeCompare(b['Broad Category']);
        if (bc !== 0) return bc;
        return a['Project ID'].localeCompare(b['Project ID']);
      });
  }, [processedRows, searchQuery]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof mappedRows>();
    mappedRows.forEach((r) => {
      const g = r['Broad Category'];
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(r);
    });
    return Array.from(map.entries()).map(([group, items]) => {
      const b = items.reduce((s, x) => s + x['Annual Budget'], 0);
      const a = items.reduce((s, x) => s + x['Annual Actual'], 0);
      const v = b - a;
      const u = b > 0 ? (a / b) * 100 : 0;
      const po = items.reduce((s, x) => s + x['Open PO (Pipeline expenditure)'], 0);
      return { group, items, b, a, v, u, po };
    });
  }, [mappedRows]);

  const grandTotals = useMemo(() => {
    const b = mappedRows.reduce((s, x) => s + x['Annual Budget'], 0);
    const a = mappedRows.reduce((s, x) => s + x['Annual Actual'], 0);
    const v = b - a;
    const u = b > 0 ? (a / b) * 100 : 0;
    const po = mappedRows.reduce((s, x) => s + x['Open PO (Pipeline expenditure)'], 0);
    return { b, a, v, u, po };
  }, [mappedRows]);

  const toggleGroup = (g: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedGroups(new Set());
      setAllExpanded(false);
    } else {
      setExpandedGroups(new Set(grouped.map((g) => g.group)));
      setAllExpanded(true);
    }
  };

  const headers = [
    'Region',
    'Funder ID',
    'Project ID',
    'Project Name',
    'Program Type',
    'Category Id',
    'Budget Line',
    'Annual Budget',
    'Annual Actual',
    'Annual Variance',
    'Utilization %',
    'Open PO (Pipeline expenditure)',
  ];

  const buildGroupedExportRows = () => {
    const out: Array<Record<string, unknown>> = [];
    grouped.forEach((g) => {
      out.push({
        Region: `${g.group} Total`,
        'Funder ID': '',
        'Project ID': '',
        'Project Name': '',
        'Program Type': '',
        'Category Id': '',
        'Budget Line': '',
        'Annual Budget': g.b,
        'Annual Actual': g.a,
        'Annual Variance': g.v,
        'Utilization %': g.u,
        'Open PO (Pipeline expenditure)': g.po,
      });
      g.items.forEach((item) => out.push({ ...item }));
    });
    return out;
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h5 className="fw-bold mb-1">Broad Category-wise Analysis</h5>
          <div className="text-muted small">
            Grouped budget utilization, variance, and Open PO pipeline commitments by Broad Category.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
          onClick={toggleAll}
          disabled={!grouped.length}
        >
          {allExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          <span>{allExpanded ? 'Collapse Rows' : 'Expand Rows'}</span>
        </button>
      </div>

      <ReportToolbar
        dataset={dataset}
        monthColumns={monthColumns}
        budgetProjectDateMapping={budgetProjectDateMapping}
        filterState={filterState}
        onFilterChange={setFilterState}
        onFilterReset={resetFilters}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search Broad Category, Project, Budget Line..."
        reportTitle="Broad Category Filters"
        onExportExcel={() =>
          downloadRowsToExcel(
            buildGroupedExportRows(),
            headers,
            'Broad_Category_wise_Analysis.xlsx',
            'Broad Category Analysis',
          )
        }
        onExportCsv={() =>
          downloadRowsToCsv(
            buildGroupedExportRows(),
            headers,
            'Broad_Category_wise_Analysis.csv',
          )
        }
        onExportPdf={() =>
          downloadRowsToPdf(
            'Broad Category-wise Analysis',
            [`Groups: ${grouped.length} | Total Annual Budget: ${formatINR(grandTotals.b)}`],
            headers,
            grouped.map((g) => [
              `${g.group} Total`,
              '',
              '',
              `${g.items.length} items`,
              '',
              '',
              '',
              formatINR(g.b),
              formatINR(g.a),
              formatINR(g.v),
              formatPct1(g.u),
              formatINR(g.po),
            ]),
            'Broad_Category_wise_Analysis.pdf',
          )
        }
        onPrint={() => window.print()}
        onExportEmail={() =>
          onEmailExport({
            subject: 'Magic Bus Broad Category-wise Analysis',
            body: [
              'BROAD CATEGORY-WISE ANALYSIS',
              `Total Annual Budget: ${formatINR(grandTotals.b)}`,
              `Total Annual Actual: ${formatINR(grandTotals.a)}`,
              `Total Variance: ${formatINR(grandTotals.v)}`,
              '',
              ...grouped.map(
                (g) =>
                  `• ${g.group}: Budget ${formatINR(g.b)} | Actual ${formatINR(g.a)} | Variance ${formatINR(g.v)} | Util ${formatPct1(g.u)}`,
              ),
            ].join('\n'),
          })
        }
      />

      <div className="mb-card p-2">
        <div className="mb-table-scroll">
          <table className="table table-sm table-hover mb-report-table">
            <thead>
              <tr>
                {headers.map((h) => (
                  <th
                    key={h}
                    className={
                      /(Budget|Actual|Variance|Open PO)/i.test(h)
                        ? 'text-end'
                        : h === 'Utilization %'
                          ? 'text-center'
                          : ''
                    }
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped.length === 0 ? (
                <tr>
                  <td colSpan={headers.length} className="text-center text-muted py-4">
                    No Broad Category data matches the current filters or search.
                  </td>
                </tr>
              ) : (
                grouped.map((g) => {
                  const isOpen = expandedGroups.has(g.group);
                  return (
                    <React.Fragment key={g.group}>
                      <tr className="mb-group-row">
                        <td colSpan={7}>
                          <button
                            type="button"
                            className={`btn btn-sm py-0 px-1 me-2 ${
                              isOpen ? 'btn-primary text-white' : 'btn-outline-primary'
                            }`}
                            onClick={() => toggleGroup(g.group)}
                          >
                            {isOpen ? <Minus size={12} /> : <Plus size={12} />}
                          </button>
                          <span>{g.group}</span>
                          <span className="text-muted fw-normal ms-2 small">
                            ({g.items.length} lines)
                          </span>
                        </td>
                        <td className="text-end tabular-nums">{formatINR(g.b)}</td>
                        <td className="text-end tabular-nums">{formatINR(g.a)}</td>
                        <td
                          className={`text-end tabular-nums ${
                            g.v < 0 ? 'status-red' : 'status-green'
                          }`}
                        >
                          {formatINR(g.v)}
                        </td>
                        <td className="text-center">
                          <span
                            className={`badge tabular-nums ${
                              g.u > 100 ? 'mb-badge-red' : 'mb-badge-green'
                            }`}
                          >
                            {formatPct1(g.u)}
                          </span>
                        </td>
                        <td className="text-end tabular-nums">{formatINR(g.po)}</td>
                      </tr>
                      {isOpen &&
                        g.items.map((r, idx) => (
                          <tr key={`${r['Project ID']}-${r['Category Id']}-${idx}`}>
                            <td>{r.Region}</td>
                            <td className="font-mono-code">{r['Funder ID']}</td>
                            <td className="font-mono-code">{r['Project ID']}</td>
                            <td>{r['Project Name']}</td>
                            <td>{r['Program Type']}</td>
                            <td className="font-mono-code">{r['Category Id']}</td>
                            <td>{r['Budget Line']}</td>
                            <td className="text-end tabular-nums">{formatINR(r['Annual Budget'])}</td>
                            <td className="text-end tabular-nums">{formatINR(r['Annual Actual'])}</td>
                            <td
                              className={`text-end fw-bold tabular-nums ${
                                r['Annual Variance'] < 0 ? 'status-red' : 'status-green'
                              }`}
                            >
                              {formatINR(r['Annual Variance'])}
                            </td>
                            <td className="text-center">
                              <span
                                className={`badge tabular-nums ${
                                  r['Utilization %'] > 100 ? 'mb-badge-red' : 'mb-badge-green'
                                }`}
                              >
                                {formatPct1(r['Utilization %'])}
                              </span>
                            </td>
                            <td className="text-end tabular-nums">
                              {formatINR(r['Open PO (Pipeline expenditure)'])}
                            </td>
                          </tr>
                        ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            {grouped.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={7}>Grand Total</td>
                  <td className="text-end tabular-nums">{formatINR(grandTotals.b)}</td>
                  <td className="text-end tabular-nums">{formatINR(grandTotals.a)}</td>
                  <td
                    className={`text-end tabular-nums ${
                      grandTotals.v < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(grandTotals.v)}
                  </td>
                  <td className="text-center tabular-nums">{formatPct1(grandTotals.u)}</td>
                  <td className="text-end tabular-nums">{formatINR(grandTotals.po)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
