import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import {
  formatINR,
  formatMonthYear,
  getProjectDateInfo,
  normalizeCategoryId,
  parseDDMMYY,
  rowMatchesGlobalSearch,
} from '../../utils/budgetEngine';
import {
  downloadAoaToCsv,
  downloadAoaToExcel,
  downloadRowsToPdf,
  type EmailPayload,
} from '../../utils/exportUtils';
import { useReportFilters } from '../../hooks/useReportFilters';
import { ReportToolbar } from '../ReportToolbar';

interface PipStatementReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

export const PipStatementReport: React.FC<PipStatementReportProps> = ({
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
    filteredRows,
  } = useReportFilters(dataset, monthColumns, budgetProjectDateMapping, funderProjectMapping);

  const [projectPage, setProjectPage] = useState(1);

  const projectIds = useMemo(() => {
    if (filterState.projectId.length > 0) return filterState.projectId;
    return Array.from(
      new Set(filteredRows.map((r) => String(r['Project Id'] || '').trim()).filter(Boolean)),
    );
  }, [filterState.projectId, filteredRows]);

  useEffect(() => {
    if (projectPage > projectIds.length) setProjectPage(1);
  }, [projectIds.length, projectPage]);

  const currentProjectId = projectIds[projectPage - 1] || '';

  const projectRowsAll = useMemo(
    () =>
      currentProjectId
        ? filteredRows.filter((r) => String(r['Project Id'] || '').trim() === currentProjectId)
        : [],
    [filteredRows, currentProjectId],
  );

  const projectRows = useMemo(() => {
    if (!searchQuery.trim()) return projectRowsAll;
    return projectRowsAll.filter((r) => rowMatchesGlobalSearch(r, searchQuery));
  }, [projectRowsAll, searchQuery]);

  const dateInfo = useMemo(
    () =>
      currentProjectId
        ? getProjectDateInfo(
            currentProjectId,
            projectRowsAll[0] || null,
            budgetProjectDateMapping,
            funderProjectMapping,
          )
        : null,
    [currentProjectId, projectRowsAll, budgetProjectDateMapping, funderProjectMapping],
  );

  const projectName =
    projectRowsAll[0]?.['Project Name'] ||
    funderProjectMapping.get(currentProjectId)?.name ||
    'Project Name Not Available';

  const relevantMonths = useMemo(() => {
    if (!dateInfo || !dateInfo.startDate.getTime() || !dateInfo.endDate.getTime()) return [];
    if (dateInfo.startDate > dateInfo.endDate) return [];

    const startMonth = new Date(
      dateInfo.startDate.getFullYear(),
      dateInfo.startDate.getMonth(),
      1,
    );
    const endMonth = new Date(dateInfo.endDate.getFullYear(), dateInfo.endDate.getMonth(), 1);
    const months: Array<{ year: number; month: number; key: string | null; label: string }> = [];

    for (let d = new Date(startMonth); d <= endMonth; d.setMonth(d.getMonth() + 1)) {
      const yr = d.getFullYear();
      const mo = d.getMonth();
      const key =
        monthColumns.find((m) => {
          const parsed = parseDDMMYY(m);
          return parsed.getTime() && parsed.getFullYear() === yr && parsed.getMonth() === mo;
        }) || null;
      months.push({
        year: yr,
        month: mo,
        key,
        label: formatMonthYear(new Date(yr, mo, 1)),
      });
    }
    return months;
  }, [dateInfo, monthColumns]);

  const groupedData = useMemo(() => {
    const map = new Map<string, BudgetRow[]>();
    projectRows.forEach((r) => {
      const bc = String(r['Broad Category'] || 'Unassigned Category');
      if (!map.has(bc)) map.set(bc, []);
      map.get(bc)!.push(r);
    });

    const monthlyTotalsBudget: Record<string, number> = {};
    const monthlyTotalsActual: Record<string, number> = {};
    relevantMonths.forEach(({ year, month }) => {
      const p = `${year}-${month}`;
      monthlyTotalsBudget[p] = 0;
      monthlyTotalsActual[p] = 0;
    });

    let totalAnnualBudget = 0;
    let totalAnnualProjectBalance = 0;

    const groups = Array.from(map.entries()).map(([broadCategory, rows]) => {
      const lines = rows.map((row) => {
        const annBudget = Number(row['Annual Budget']) || 0;
        totalAnnualBudget += annBudget;
        let rowPeriodActual = 0;
        const cells = relevantMonths.map(({ key, year, month }) => {
          const p = `${year}-${month}`;
          const bVal = key ? Number(row[`Budget ${key}`]) || 0 : 0;
          const aVal = key ? Number(row[`Actual ${key}`]) || 0 : 0;
          monthlyTotalsBudget[p] += bVal;
          monthlyTotalsActual[p] += aVal;
          rowPeriodActual += aVal;
          return { period: p, bVal, aVal };
        });
        const annualBalance = annBudget - rowPeriodActual;
        totalAnnualProjectBalance += annualBalance;
        return { row, annBudget, cells, annualBalance };
      });
      return { broadCategory, lines };
    });

    return {
      groups,
      monthlyTotalsBudget,
      monthlyTotalsActual,
      totalAnnualBudget,
      totalAnnualProjectBalance,
    };
  }, [projectRows, relevantMonths]);

  const buildAoa = (): unknown[][] => {
    const headers = [
      'Broad Category',
      'Category Id',
      'Budget Line',
      'Annual Budget',
      ...relevantMonths.flatMap((m) => [`${m.label} Budget`, `${m.label} Actual`]),
      'Annual Balance',
    ];
    const rows: unknown[][] = [headers];
    groupedData.groups.forEach((g) => {
      g.lines.forEach((l) => {
        rows.push([
          g.broadCategory,
          normalizeCategoryId(l.row['Category Id']),
          l.row['Budget Line'],
          l.annBudget,
          ...l.cells.flatMap((c) => [c.bVal, c.aVal]),
          l.annualBalance,
        ]);
      });
    });
    rows.push([
      'Total',
      '',
      '',
      groupedData.totalAnnualBudget,
      ...relevantMonths.flatMap((m) => {
        const p = `${m.year}-${m.month}`;
        return [groupedData.monthlyTotalsBudget[p] || 0, groupedData.monthlyTotalsActual[p] || 0];
      }),
      groupedData.totalAnnualProjectBalance,
    ]);
    return rows;
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3">
        <h5 className="fw-bold mb-1">Project-wise PIP Analysis Statement</h5>
        <div className="text-muted small">
          Projected Implementation Plan driven strictly by Projected Start/End Dates in Budget Vs Actual files.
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
        searchPlaceholder="Search Category Id, Broad Category, Budget Line..."
        reportTitle="PIP Statement Filters"
        onExportExcel={() => {
          const aoa = buildAoa();
          downloadAoaToExcel(aoa, `PIP_Statement_${currentProjectId || 'Report'}.xlsx`, 'PIP Statement', 0);
        }}
        onExportCsv={() =>
          downloadAoaToCsv(buildAoa(), `PIP_Statement_${currentProjectId || 'Report'}.csv`)
        }
        onExportPdf={() => {
          const aoa = buildAoa();
          const headers = aoa[0].map(String);
          const body = aoa.slice(1).map((r) => r.map((v) => (typeof v === 'number' ? formatINR(v) : String(v ?? ''))));
          downloadRowsToPdf(
            `PIP Statement — ${projectName} (${currentProjectId})`,
            [
              dateInfo && dateInfo.startDate.getTime()
                ? `Period: ${formatMonthYear(dateInfo.startDate)} to ${formatMonthYear(dateInfo.endDate)}`
                : 'Period: N/A',
            ],
            headers,
            body,
            `PIP_Statement_${currentProjectId || 'Report'}.pdf`,
          );
        }}
        onPrint={() => window.print()}
        onExportEmail={() =>
          onEmailExport({
            subject: `PIP Analysis Statement: ${projectName} (${currentProjectId})`,
            body: [
              'PROJECT-WISE PIP ANALYSIS STATEMENT',
              `Project: ${projectName} (${currentProjectId})`,
              `Period: ${
                dateInfo?.startDate.getTime() && dateInfo?.endDate.getTime()
                  ? `${formatMonthYear(dateInfo.startDate)} to ${formatMonthYear(dateInfo.endDate)}`
                  : 'N/A'
              }`,
              `Total Annual Budget: ${formatINR(groupedData.totalAnnualBudget)}`,
              `Total Annual Balance: ${formatINR(groupedData.totalAnnualProjectBalance)}`,
            ].join('\n'),
          })
        }
      />

      <div className="mb-card p-2">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 px-2 py-2 mb-2 bg-light rounded border">
          <div className="fw-bold text-primary small">
            Project Id: <span className="font-mono-code text-dark">{currentProjectId || '—'}</span>
            <span className="mx-2 text-muted">|</span>
            <span className="text-dark">{projectName}</span>
            {dateInfo && dateInfo.startDate.getTime() > 0 && dateInfo.endDate.getTime() > 0 && (
              <span className="text-muted ms-2">
                ({formatMonthYear(dateInfo.startDate)} to {formatMonthYear(dateInfo.endDate)})
              </span>
            )}
          </div>
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-outline-primary btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
              disabled={!projectIds.length || projectPage <= 1}
              onClick={() => setProjectPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} />
              <span>Previous Project</span>
            </button>
            <span className="small fw-semibold text-secondary tabular-nums">
              {projectIds.length
                ? `Project ${projectPage} of ${projectIds.length}: ${currentProjectId}`
                : 'Project 0 of 0'}
            </span>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
              disabled={!projectIds.length || projectPage >= projectIds.length}
              onClick={() => setProjectPage((p) => Math.min(projectIds.length, p + 1))}
            >
              <span>Next Project</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {!currentProjectId ? (
          <div className="text-center text-muted py-4 small">
            No projects match the current report filters.
          </div>
        ) : !relevantMonths.length ? (
          <div className="text-center text-danger border rounded p-3 small">
            Projected Start Date / Projected End Date could not be found or is invalid in a{' '}
            <strong>Budget Vs Actual</strong> file for Project Id <strong>{currentProjectId}</strong>.
          </div>
        ) : (
          <div className="mb-table-scroll">
            <table className="table table-sm table-bordered table-striped mb-report-table">
              <thead>
                <tr>
                  <th rowSpan={2} className="align-middle pip-sticky-col-1">
                    Category Id
                  </th>
                  <th rowSpan={2} className="align-middle pip-sticky-col-2">
                    Budget Line
                  </th>
                  <th rowSpan={2} className="align-middle text-end pip-sticky-col-3">
                    Annual Budget
                  </th>
                  {relevantMonths.map((m) => (
                    <th key={`${m.year}-${m.month}`} colSpan={2} className="text-center">
                      {m.label}
                    </th>
                  ))}
                  <th rowSpan={2} className="align-middle text-end">
                    Annual Balance
                  </th>
                </tr>
                <tr>
                  {relevantMonths.map((m) => (
                    <React.Fragment key={`sub-${m.year}-${m.month}`}>
                      <th className="text-end">Budget</th>
                      <th className="text-end">Actual</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedData.groups.map((grp) => (
                  <React.Fragment key={grp.broadCategory}>
                    <tr className="mb-group-row">
                      <td colSpan={relevantMonths.length * 2 + 4}>{grp.broadCategory}</td>
                    </tr>
                    {grp.lines.map((line, idx) => (
                      <tr key={`${line.row['Category Id']}-${idx}`}>
                        <td className="font-mono-code pip-sticky-col-1">
                          {normalizeCategoryId(line.row['Category Id'])}
                        </td>
                        <td className="pip-sticky-col-2">{line.row['Budget Line']}</td>
                        <td className="text-end tabular-nums pip-sticky-col-3">
                          {line.annBudget === 0 ? '' : formatINR(line.annBudget)}
                        </td>
                        {line.cells.map((c) => (
                          <React.Fragment key={c.period}>
                            <td
                              className={`text-end tabular-nums ${c.bVal < 0 ? 'status-red' : ''}`}
                            >
                              {c.bVal === 0 ? '' : formatINR(c.bVal)}
                            </td>
                            <td
                              className={`text-end tabular-nums ${c.aVal < 0 ? 'status-red' : ''}`}
                            >
                              {c.aVal === 0 ? '' : formatINR(c.aVal)}
                            </td>
                          </React.Fragment>
                        ))}
                        <td
                          className={`text-end fw-bold tabular-nums ${
                            line.annualBalance < 0 ? 'status-red' : 'status-green'
                          }`}
                        >
                          {formatINR(line.annualBalance)}
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="pip-sticky-col-1" />
                  <td className="pip-sticky-col-2">Total</td>
                  <td className="text-end tabular-nums pip-sticky-col-3">
                    {formatINR(groupedData.totalAnnualBudget)}
                  </td>
                  {relevantMonths.map((m) => {
                    const p = `${m.year}-${m.month}`;
                    const b = groupedData.monthlyTotalsBudget[p] || 0;
                    const a = groupedData.monthlyTotalsActual[p] || 0;
                    return (
                      <React.Fragment key={`foot-${p}`}>
                        <td className="text-end tabular-nums">{b === 0 ? '' : formatINR(b)}</td>
                        <td className="text-end tabular-nums">{a === 0 ? '' : formatINR(a)}</td>
                      </React.Fragment>
                    );
                  })}
                  <td
                    className={`text-end tabular-nums ${
                      groupedData.totalAnnualProjectBalance < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(groupedData.totalAnnualProjectBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
