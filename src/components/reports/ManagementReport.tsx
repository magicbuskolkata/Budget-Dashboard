import React, { useMemo, useState } from 'react';
import type {
  BudgetDateMeta,
  BudgetRow,
  FunderProjectMeta,
  ManagementReportTab,
  ProcessedBudgetRow,
} from '../../types/budget';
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

interface ManagementReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

const SUB_TABS: Array<{ id: ManagementReportTab; label: string }> = [
  { id: 'project', label: 'Project-wise Analysis' },
  { id: 'region', label: 'Region-wise Analysis' },
  { id: 'funder', label: 'Funder-wise Analysis' },
  { id: 'top10', label: 'Top 10 Utilization' },
  { id: 'underutilization', label: 'Underutilization Analysis' },
  { id: 'overspend', label: 'Overspend Analysis' },
];

function aggregateGroup(rows: ProcessedBudgetRow[], key: 'Region' | 'Funder Name' | 'Project Id') {
  const map = new Map<
    string,
    { name: string; budget: number; actual: number; openPO: number; projects: Set<string> }
  >();
  rows.forEach((r) => {
    const group = String(r[key] || 'Unassigned').trim() || 'Unassigned';
    if (!map.has(group)) {
      map.set(group, { name: group, budget: 0, actual: 0, openPO: 0, projects: new Set() });
    }
    const x = map.get(group)!;
    x.budget += Number(r.AnnualBudgetCalc) || 0;
    x.actual += Number(r.ActualTotalCalc) || 0;
    x.openPO += Number(r.OpenPOVal) || 0;
    x.projects.add(String(r['Project Id'] || '').trim());
  });
  return Array.from(map.values()).map((x) => ({
    name: x.name,
    projects: x.projects.size,
    budget: x.budget,
    actual: x.actual,
    variance: x.budget - x.actual,
    utilization: x.budget > 0 ? (x.actual / x.budget) * 100 : 0,
    openPO: x.openPO,
  }));
}

function buildDuplicateBudgetLineAnalysis(rows: ProcessedBudgetRow[], overspend: boolean) {
  const map = new Map<
    string,
    {
      project: string;
      projectName: string;
      line: string;
      categories: Set<string>;
      broadCategories: Set<string>;
      categoryNames: Set<string>;
      budget: number;
      actual: number;
    }
  >();

  rows.forEach((r) => {
    const project = String(r['Project Id'] || '').trim();
    const line = String(r['Budget Line'] || '').trim();
    if (!project || !line) return;
    const key = `${project}||${line}`;
    if (!map.has(key)) {
      map.set(key, {
        project,
        projectName: String(r['Project Name'] || ''),
        line,
        categories: new Set(),
        broadCategories: new Set(),
        categoryNames: new Set(),
        budget: 0,
        actual: 0,
      });
    }
    const x = map.get(key)!;
    if (r['Category Id']) x.categories.add(normalizeCategoryId(r['Category Id']));
    if (r['Broad Category']) x.broadCategories.add(String(r['Broad Category']).trim());
    if (r['Category Name']) x.categoryNames.add(String(r['Category Name']).trim());
    x.budget += Number(r.AnnualBudgetCalc) || 0;
    x.actual += Number(r.ActualTotalCalc) || 0;
  });

  return Array.from(map.values())
    .map((x) => ({
      'Project Id': x.project,
      'Project Name': x.projectName,
      'Broad Category': Array.from(x.broadCategories).join(', '),
      'Category Name': Array.from(x.categoryNames).join(', '),
      'Budget Line': x.line,
      'Category Code': Array.from(x.categories).join(', '),
      'Annual Budget': x.budget,
      'Annual Actual': x.actual,
      Variance: x.budget - x.actual,
      'Utilization %': x.budget > 0 ? (x.actual / x.budget) * 100 : 0,
    }))
    .filter((x) =>
      overspend ? x['Annual Budget'] < x['Annual Actual'] : x['Annual Budget'] > x['Annual Actual'],
    )
    .sort((a, b) => (overspend ? a.Variance - b.Variance : b.Variance - a.Variance));
}

export const ManagementReport: React.FC<ManagementReportProps> = ({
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

  const [activeTab, setActiveTab] = useState<ManagementReportTab>('project');

  const { headers, displayRows } = useMemo(() => {
    if (activeTab === 'project') {
      const map = new Map<
        string,
        { id: string; projectName: string; budget: number; actual: number; openPO: number }
      >();
      processedRows.forEach((r) => {
        const id = String(r['Project Id'] || '').trim() || 'Unassigned';
        if (!map.has(id)) {
          map.set(id, {
            id,
            projectName: String(r['Project Name'] || ''),
            budget: 0,
            actual: 0,
            openPO: 0,
          });
        }
        const x = map.get(id)!;
        if (!x.projectName && r['Project Name']) x.projectName = String(r['Project Name']);
        x.budget += Number(r.AnnualBudgetCalc) || 0;
        x.actual += Number(r.ActualTotalCalc) || 0;
        x.openPO += Number(r.OpenPOVal) || 0;
      });
      const rows = Array.from(map.values())
        .map((x) => ({
          'Project Id': x.id,
          'Project Name': x.projectName,
          'Annual Budget': x.budget,
          'Annual Actual': x.actual,
          Variance: x.budget - x.actual,
          'Utilization %': x.budget > 0 ? (x.actual / x.budget) * 100 : 0,
          'Open PO (Pipeline expenses)': x.openPO,
        }))
        .filter((r) => rowMatchesGlobalSearch(r, searchQuery));
      return {
        headers: [
          'Project Id',
          'Project Name',
          'Annual Budget',
          'Annual Actual',
          'Variance',
          'Utilization %',
          'Open PO (Pipeline expenses)',
        ],
        displayRows: rows,
      };
    }

    if (activeTab === 'region' || activeTab === 'funder') {
      const colLabel = activeTab === 'region' ? 'Region' : 'Funder Name';
      const rows = aggregateGroup(
        processedRows,
        activeTab === 'region' ? 'Region' : 'Funder Name',
      )
        .map((x) => ({
          [colLabel]: x.name,
          Projects: x.projects,
          'Annual Budget': x.budget,
          'Annual Actual': x.actual,
          Variance: x.variance,
          'Utilization %': x.utilization,
          'Open PO (Pipeline expenses)': x.openPO,
        }))
        .filter((r) => rowMatchesGlobalSearch(r, searchQuery));
      return {
        headers: [
          colLabel,
          'Projects',
          'Annual Budget',
          'Annual Actual',
          'Variance',
          'Utilization %',
          'Open PO (Pipeline expenses)',
        ],
        displayRows: rows,
      };
    }

    if (activeTab === 'top10') {
      const items = aggregateGroup(processedRows, 'Project Id')
        .map((x) => ({
          projectId: x.name,
          projectName:
            String(
              processedRows.find((r) => String(r['Project Id'] || '').trim() === x.name)?.[
                'Project Name'
              ] || '',
            ),
          budget: x.budget,
          actual: x.actual,
          variance: x.variance,
          utilization: x.utilization,
        }))
        .sort((a, b) => b.utilization - a.utilization || b.budget - a.budget)
        .slice(0, 10)
        .map((x, idx) => ({
          Rank: idx + 1,
          'Project Id': x.projectId,
          'Project Name': x.projectName,
          'Annual Budget': x.budget,
          'Annual Actual': x.actual,
          Variance: x.variance,
          'Utilization %': x.utilization,
        }))
        .filter((r) => rowMatchesGlobalSearch(r, searchQuery));
      return {
        headers: [
          'Rank',
          'Project Id',
          'Project Name',
          'Annual Budget',
          'Annual Actual',
          'Variance',
          'Utilization %',
        ],
        displayRows: items,
      };
    }

    const rows = buildDuplicateBudgetLineAnalysis(processedRows, activeTab === 'overspend').filter(
      (r) => rowMatchesGlobalSearch(r, searchQuery),
    );
    return {
      headers: [
        'Project Id',
        'Project Name',
        'Broad Category',
        'Category Name',
        'Budget Line',
        'Category Code',
        'Annual Budget',
        'Annual Actual',
        'Variance',
        'Utilization %',
      ],
      displayRows: rows,
    };
  }, [activeTab, processedRows, searchQuery]);

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3">
        <h5 className="fw-bold mb-2">Management Analysis Report</h5>
        <div className="d-flex flex-wrap gap-1">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn btn-sm ${
                activeTab === t.id ? 'btn-primary fw-semibold' : 'btn-outline-primary'
              }`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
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
        searchPlaceholder="Search management report rows..."
        reportTitle="Management Report Filters"
        onExportExcel={() =>
          downloadRowsToExcel(
            displayRows,
            headers,
            `Management_${activeTab}_Analysis.xlsx`,
            'Management Analysis',
          )
        }
        onExportCsv={() =>
          downloadRowsToCsv(displayRows, headers, `Management_${activeTab}_Analysis.csv`)
        }
        onExportPdf={() =>
          downloadRowsToPdf(
            `Management Report — ${SUB_TABS.find((t) => t.id === activeTab)?.label || ''}`,
            [`Rows: ${displayRows.length}`],
            headers,
            displayRows.map((r) =>
              headers.map((h) => {
                const v = r[h as keyof typeof r];
                if (typeof v === 'number') {
                  if (h === 'Utilization %') return formatPct1(v);
                  if (h === 'Rank' || h === 'Projects') return v;
                  return formatINR(v);
                }
                return String(v ?? '');
              }),
            ),
            `Management_${activeTab}_Analysis.pdf`,
          )
        }
        onPrint={() => window.print()}
        onExportEmail={() =>
          onEmailExport({
            subject: `Management Analysis: ${SUB_TABS.find((t) => t.id === activeTab)?.label || ''}`,
            body: [
              `MANAGEMENT REPORT — ${SUB_TABS.find((t) => t.id === activeTab)?.label || ''}`,
              `Records: ${displayRows.length}`,
              '',
              ...displayRows.slice(0, 25).map((r) =>
                headers
                  .slice(0, 6)
                  .map((h) => {
                    const v = r[h as keyof typeof r];
                    return `${h}: ${typeof v === 'number' && /(Budget|Actual|Variance|Open PO)/i.test(h) ? formatINR(v) : v}`;
                  })
                  .join(' | '),
              ),
            ].join('\n'),
          })
        }
      />

      <div className="mb-card p-2">
        <div className="mb-table-scroll">
          <table className="table table-sm table-striped table-hover mb-report-table">
            <thead>
              <tr>
                {headers.map((h) => (
                  <th
                    key={h}
                    className={
                      /(Budget|Actual|Variance|Open PO|Rank|Projects)/i.test(h)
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
              {displayRows.length === 0 ? (
                <tr>
                  <td colSpan={headers.length} className="text-center text-muted py-4">
                    No records match this management analysis view.
                  </td>
                </tr>
              ) : (
                displayRows.map((row, idx) => (
                  <tr key={idx}>
                    {headers.map((h) => {
                      const val = row[h as keyof typeof row];
                      if (h === 'Variance') {
                        const n = Number(val) || 0;
                        return (
                          <td
                            key={h}
                            className={`text-end fw-bold tabular-nums ${
                              n < 0 ? 'status-red' : 'status-green'
                            }`}
                          >
                            {formatINR(n)}
                          </td>
                        );
                      }
                      if (h === 'Utilization %') {
                        const n = Number(val) || 0;
                        return (
                          <td key={h} className="text-center">
                            <span
                              className={`badge tabular-nums ${
                                n > 100 ? 'mb-badge-red' : 'mb-badge-green'
                              }`}
                            >
                              {formatPct1(n)}
                            </span>
                          </td>
                        );
                      }
                      if (/(Budget|Actual|Open PO)/i.test(h)) {
                        return (
                          <td key={h} className="text-end tabular-nums">
                            {formatINR(Number(val) || 0)}
                          </td>
                        );
                      }
                      if (h === 'Rank' || h === 'Projects') {
                        return (
                          <td key={h} className="text-end fw-bold tabular-nums">
                            {String(val ?? '')}
                          </td>
                        );
                      }
                      return (
                        <td
                          key={h}
                          className={h === 'Project Id' || h === 'Category Code' ? 'font-mono-code' : ''}
                        >
                          {String(val ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
