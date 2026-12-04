import React, { useMemo } from 'react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import { formatINR, formatPct1, rowMatchesGlobalSearch } from '../../utils/budgetEngine';
import {
  downloadRowsToCsv,
  downloadRowsToExcel,
  downloadRowsToPdf,
  type EmailPayload,
} from '../../utils/exportUtils';
import { useReportFilters } from '../../hooks/useReportFilters';
import { ReportToolbar } from '../ReportToolbar';

interface ProjectSummaryReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

export const ProjectSummaryReport: React.FC<ProjectSummaryReportProps> = ({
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

  const summaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        region: string;
        funder: string;
        program: string;
        budget: number;
        actual: number;
      }
    >();

    processedRows.forEach((r) => {
      const id = String(r['Project Id'] || '').trim();
      if (!id) return;
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: String(r['Project Name'] || ''),
          region: String(r.Region || ''),
          funder: String(r['Funder Name'] || ''),
          program: String(r['Program Type'] || ''),
          budget: 0,
          actual: 0,
        });
      }
      const x = map.get(id)!;
      x.budget += Number(r.AnnualBudgetCalc) || 0;
      x.actual += Number(r.ActualTotalCalc) || 0;
    });

    return Array.from(map.values())
      .map((x) => ({
        'Project Id': x.id,
        'Project Name': x.name,
        Region: x.region,
        'Funder Name': x.funder,
        'Program Type': x.program,
        'Annual Budget': x.budget,
        'Annual Actual': x.actual,
        Variance: x.budget - x.actual,
        'Utilization %': x.budget > 0 ? (x.actual / x.budget) * 100 : 0,
      }))
      .filter((row) => rowMatchesGlobalSearch(row, searchQuery));
  }, [processedRows, searchQuery]);

  const totals = useMemo(() => {
    const budget = summaryRows.reduce((s, r) => s + r['Annual Budget'], 0);
    const actual = summaryRows.reduce((s, r) => s + r['Annual Actual'], 0);
    const variance = budget - actual;
    const utilization = budget > 0 ? (actual / budget) * 100 : 0;
    return { budget, actual, variance, utilization };
  }, [summaryRows]);

  const headers = [
    'Project Id',
    'Project Name',
    'Region',
    'Funder Name',
    'Program Type',
    'Annual Budget',
    'Annual Actual',
    'Variance',
    'Utilization %',
  ];

  const exportEmail = () => {
    const lines = summaryRows.slice(0, 25).map(
      (r) =>
        `• ${r['Project Id']} (${r['Project Name']}): Budget ${formatINR(r['Annual Budget'])} | Actual ${formatINR(r['Annual Actual'])} | Variance ${formatINR(r.Variance)} | Util ${formatPct1(r['Utilization %'])}`,
    );
    onEmailExport({
      subject: `Magic Bus Project Summary Report (${summaryRows.length} Projects)`,
      body: [
        'PROJECT SUMMARY REPORT — MAGIC BUS INDIA FOUNDATION',
        `Projects Shown: ${summaryRows.length}`,
        `Total Annual Budget: ${formatINR(totals.budget)}`,
        `Total Annual Actual: ${formatINR(totals.actual)}`,
        `Total Variance: ${formatINR(totals.variance)}`,
        `Utilization: ${formatPct1(totals.utilization)}`,
        '',
        ...lines,
      ].join('\n'),
    });
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3">
        <h5 className="fw-bold mb-1">Project Summary Report</h5>
        <div className="text-muted small">
          Consolidated annual budget, actual expenditure, variance, and utilization per Project ID.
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
        searchPlaceholder="Search Project ID, Name, Region, Funder..."
        reportTitle="Project Summary Filters"
        onExportExcel={() =>
          downloadRowsToExcel(summaryRows, headers, 'Project_Summary_Report.xlsx', 'Project Summary')
        }
        onExportCsv={() => downloadRowsToCsv(summaryRows, headers, 'Project_Summary_Report.csv')}
        onExportPdf={() =>
          downloadRowsToPdf(
            'Project Summary Report',
            [`Projects: ${summaryRows.length} | Total Budget: ${formatINR(totals.budget)} | Actual: ${formatINR(totals.actual)}`],
            headers,
            summaryRows.map((r) => [
              r['Project Id'],
              r['Project Name'],
              r.Region,
              r['Funder Name'],
              r['Program Type'],
              formatINR(r['Annual Budget']),
              formatINR(r['Annual Actual']),
              formatINR(r.Variance),
              formatPct1(r['Utilization %']),
            ]),
            'Project_Summary_Report.pdf',
          )
        }
        onPrint={() => window.print()}
        onExportEmail={exportEmail}
      />

      <div className="mb-card p-2">
        <div className="mb-table-scroll">
          <table className="table table-sm table-striped table-hover mb-report-table">
            <thead>
              <tr>
                <th>Project Id</th>
                <th>Project Name</th>
                <th>Region</th>
                <th>Funder Name</th>
                <th>Program Type</th>
                <th className="text-end">Annual Budget</th>
                <th className="text-end">Annual Actual</th>
                <th className="text-end">Variance</th>
                <th className="text-center">Utilization %</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center text-muted py-4">
                    No matching projects found.
                  </td>
                </tr>
              ) : (
                summaryRows.map((row) => (
                  <tr key={row['Project Id']}>
                    <td className="font-mono-code">{row['Project Id']}</td>
                    <td>{row['Project Name']}</td>
                    <td>{row.Region}</td>
                    <td>{row['Funder Name']}</td>
                    <td>{row['Program Type']}</td>
                    <td className="text-end tabular-nums">{formatINR(row['Annual Budget'])}</td>
                    <td className="text-end tabular-nums">{formatINR(row['Annual Actual'])}</td>
                    <td
                      className={`text-end fw-bold tabular-nums ${
                        row.Variance < 0 ? 'status-red' : 'status-green'
                      }`}
                    >
                      {formatINR(row.Variance)}
                    </td>
                    <td className="text-center">
                      <span
                        className={`badge tabular-nums ${
                          row['Utilization %'] > 100 ? 'mb-badge-red' : 'mb-badge-green'
                        }`}
                      >
                        {formatPct1(row['Utilization %'])}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {summaryRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>Total ({summaryRows.length} Projects)</td>
                  <td className="text-end tabular-nums">{formatINR(totals.budget)}</td>
                  <td className="text-end tabular-nums">{formatINR(totals.actual)}</td>
                  <td
                    className={`text-end tabular-nums ${
                      totals.variance < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(totals.variance)}
                  </td>
                  <td className="text-center tabular-nums">{formatPct1(totals.utilization)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
