import React, { useMemo } from 'react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import { getProjectDateInfo, rowMatchesGlobalSearch } from '../../utils/budgetEngine';
import {
  downloadRowsToCsv,
  downloadRowsToExcel,
  downloadRowsToPdf,
  type EmailPayload,
} from '../../utils/exportUtils';
import { useReportFilters } from '../../hooks/useReportFilters';
import { ReportToolbar } from '../ReportToolbar';

interface ProjectStatusReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

export const ProjectStatusReport: React.FC<ProjectStatusReportProps> = ({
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

  const statusRows = useMemo(() => {
    const map = new Map<string, BudgetRow>();
    processedRows.forEach((r) => {
      const id = String(r['Project Id'] || '').trim();
      if (id && !map.has(id)) map.set(id, r);
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const fmt = (d: Date) =>
      d && !Number.isNaN(d.getTime()) && d.getTime() > 0
        ? `${String(d.getDate()).padStart(2, '0')}-${d.toLocaleString('en', { month: 'short' })}-${d.getFullYear()}`
        : '';

    return Array.from(map.values())
      .map((r) => {
        const id = String(r['Project Id'] || '').trim();
        const info = getProjectDateInfo(id, r, budgetProjectDateMapping, funderProjectMapping);
        const start = info.startDate;
        const end = info.endDate;
        let status = 'Unknown';
        if (start && end && start.getTime() > 0 && end.getTime() > 0) {
          if (today < start) status = 'Not Started';
          else if (today > end) status = 'Closed';
          else status = 'Active';
        }
        const daysStart =
          start && start.getTime() > 0
            ? Math.floor((today.getTime() - start.getTime()) / 86400000)
            : '';
        const daysEnd =
          end && end.getTime() > 0
            ? Math.ceil((end.getTime() - today.getTime()) / 86400000)
            : '';

        return {
          'Project Id': r['Project Id'] || '',
          'Project Name': r['Project Name'] || '',
          Region: r.Region || '',
          'Funder Name': r['Funder Name'] || '',
          'Program Type': r['Program Type'] || '',
          'Project Start Date': fmt(start),
          'Project End Date': fmt(end),
          Status: status,
          'Days from Start': daysStart,
          'Days to End': daysEnd,
        };
      })
      .filter((row) => rowMatchesGlobalSearch(row, searchQuery));
  }, [processedRows, budgetProjectDateMapping, funderProjectMapping, searchQuery]);

  const headers = [
    'Project Id',
    'Project Name',
    'Region',
    'Funder Name',
    'Program Type',
    'Project Start Date',
    'Project End Date',
    'Status',
    'Days from Start',
    'Days to End',
  ];

  const counts = useMemo(() => {
    return statusRows.reduce(
      (acc, r) => {
        if (r.Status === 'Active') acc.active++;
        else if (r.Status === 'Closed') acc.closed++;
        else if (r.Status === 'Not Started') acc.notStarted++;
        else acc.unknown++;
        return acc;
      },
      { active: 0, closed: 0, notStarted: 0, unknown: 0 },
    );
  }, [statusRows]);

  const exportEmail = () => {
    onEmailExport({
      subject: `Magic Bus Project Status Report (${statusRows.length} Projects)`,
      body: [
        'PROJECT STATUS REPORT — MAGIC BUS INDIA FOUNDATION',
        `Active: ${counts.active} | Not Started: ${counts.notStarted} | Closed: ${counts.closed} | Unknown: ${counts.unknown}`,
        '',
        ...statusRows
          .slice(0, 30)
          .map(
            (r) =>
              `• ${r['Project Id']} (${r['Project Name']}) — ${r.Status} (${r['Project Start Date']} to ${r['Project End Date']}, Days to End: ${r['Days to End']})`,
          ),
      ].join('\n'),
    });
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h5 className="fw-bold mb-1">Project Status Report</h5>
          <div className="text-muted small">
            Lifecycle status evaluated against today&apos;s date using Budget Vs Actual projected start & end dates.
          </div>
        </div>
        <div className="d-flex gap-2 flex-wrap small">
          <span className="badge mb-badge-green px-2 py-1">Active: {counts.active}</span>
          <span className="badge mb-badge-blue px-2 py-1">Not Started: {counts.notStarted}</span>
          <span className="badge mb-badge-red px-2 py-1">Closed: {counts.closed}</span>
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
        searchPlaceholder="Search Project ID, Name, Status, Dates..."
        reportTitle="Project Status Filters"
        onExportExcel={() =>
          downloadRowsToExcel(statusRows, headers, 'Project_Status_Report.xlsx', 'Project Status')
        }
        onExportCsv={() => downloadRowsToCsv(statusRows, headers, 'Project_Status_Report.csv')}
        onExportPdf={() =>
          downloadRowsToPdf(
            'Project Status Report',
            [`Active: ${counts.active} | Not Started: ${counts.notStarted} | Closed: ${counts.closed}`],
            headers,
            statusRows.map((r) => headers.map((h) => r[h as keyof typeof r] ?? '')),
            'Project_Status_Report.pdf',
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
                {headers.map((h) => (
                  <th key={h} className={h.startsWith('Days') ? 'text-end' : ''}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {statusRows.length === 0 ? (
                <tr>
                  <td colSpan={headers.length} className="text-center text-muted py-4">
                    No projects match the current filters or search.
                  </td>
                </tr>
              ) : (
                statusRows.map((row) => {
                  const statusClass =
                    row.Status === 'Active'
                      ? 'mb-badge-green'
                      : row.Status === 'Closed'
                        ? 'mb-badge-red'
                        : row.Status === 'Not Started'
                          ? 'mb-badge-blue'
                          : 'mb-badge-amber';
                  return (
                    <tr key={String(row['Project Id'])}>
                      <td className="font-mono-code">{row['Project Id']}</td>
                      <td>{row['Project Name']}</td>
                      <td>{row.Region}</td>
                      <td>{row['Funder Name']}</td>
                      <td>{row['Program Type']}</td>
                      <td className="tabular-nums">{row['Project Start Date']}</td>
                      <td className="tabular-nums">{row['Project End Date']}</td>
                      <td>
                        <span className={`badge ${statusClass}`}>{row.Status}</span>
                      </td>
                      <td className="text-end tabular-nums">{row['Days from Start']}</td>
                      <td
                        className={`text-end tabular-nums ${
                          row['Days to End'] !== '' && Number(row['Days to End']) < 0
                            ? 'status-red fw-bold'
                            : ''
                        }`}
                      >
                        {row['Days to End']}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
