import React, { useMemo } from 'react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import {
  formatINR,
  formatMonthYear,
  formatNumberIN,
  formatPct1,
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

interface BudgetVsActualReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
}

const STATIC_HEADS = [
  'Funder ID',
  'Funder Name',
  'Region',
  'Project Id',
  'Project Name',
  'Category Id',
  'Category Name',
  'Broad Category-US',
  'Program Type',
  'Budget Line',
  'Unit',
  'Rate',
] as const;

export const BudgetVsActualReport: React.FC<BudgetVsActualReportProps> = ({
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
    activeMonths,
    filteredRows,
  } = useReportFilters(dataset, monthColumns, budgetProjectDateMapping, funderProjectMapping);

  const projectIds = useMemo(() => {
    if (filterState.projectId.length > 0) return filterState.projectId;
    return Array.from(
      new Set(filteredRows.map((r) => String(r['Project Id'] || '').trim()).filter(Boolean)),
    );
  }, [filterState.projectId, filteredRows]);

  const months = useMemo(() => {
    const ranges = projectIds
      .map((id) =>
        getProjectDateInfo(
          id,
          filteredRows.find((r) => String(r['Project Id'] || '').trim() === id) || null,
          budgetProjectDateMapping,
          funderProjectMapping,
        ),
      )
      .filter(
        (x) =>
          x.startDate.getTime() > 0 &&
          x.endDate.getTime() > 0 &&
          x.startDate <= x.endDate,
      );

    if (!ranges.length) return [];
    const start = new Date(Math.min(...ranges.map((x) => x.startDate.getTime())));
    const end = new Date(Math.max(...ranges.map((x) => x.endDate.getTime())));
    const list: Array<{ key: string | null; label: string; year: number; month: number }> = [];

    for (
      let d = new Date(start.getFullYear(), start.getMonth(), 1);
      d <= new Date(end.getFullYear(), end.getMonth(), 1);
      d.setMonth(d.getMonth() + 1)
    ) {
      const yr = d.getFullYear();
      const mo = d.getMonth();
      const key =
        monthColumns.find((m) => {
          const parsed = parseDDMMYY(m);
          return parsed.getTime() && parsed.getFullYear() === yr && parsed.getMonth() === mo;
        }) || null;
      list.push({
        key,
        label: formatMonthYear(new Date(yr, mo, 1)),
        year: yr,
        month: mo,
      });
    }
    return list;
  }, [projectIds, filteredRows, budgetProjectDateMapping, funderProjectMapping, monthColumns]);

  const model = useMemo(() => {
    const rows = filteredRows
      .filter((r) => rowMatchesGlobalSearch(r, searchQuery))
      .map((r) => {
        const ytdBudget = activeMonths.reduce((s, m) => s + (Number(r[`Budget ${m}`]) || 0), 0);
        const ytdActual = activeMonths.reduce((s, m) => s + (Number(r[`Actual ${m}`]) || 0), 0);
        const annualBudget = Number(r['Annual Budget']) || 0;
        const annualActual = monthColumns.reduce(
          (s, m) => s + (Number(r[`Actual ${m}`]) || 0),
          0,
        );
        const monthValues: Record<string, { budget: number; actual: number }> = {};
        months.forEach((m) => {
          monthValues[m.label] = {
            budget: m.key ? Number(r[`Budget ${m.key}`]) || 0 : 0,
            actual: m.key ? Number(r[`Actual ${m.key}`]) || 0 : 0,
          };
        });
        return {
          'Funder ID': r['Funder ID'] || '',
          'Funder Name': r['Funder Name'] || '',
          Region: r.Region || '',
          'Project Id': r['Project Id'] || '',
          'Project Name': r['Project Name'] || '',
          'Category Id': normalizeCategoryId(r['Category Id']),
          'Category Name': r['Category Name'] || '',
          'Broad Category-US': r['Broad Category-US'] || r['Broad Category'] || '',
          'Program Type': r['Program Type'] || '',
          'Budget Line': r['Budget Line'] || '',
          Unit: r.Unit || '',
          Rate: r.Rate ?? '',
          monthValues,
          'YTD Budget': ytdBudget,
          'Annual Budget': annualBudget,
          'Total YTD Actual': ytdActual,
          'Total Annual Actual': annualActual,
          'Total YTD Variance': ytdBudget - ytdActual,
          'Total Annual Variance': annualBudget - annualActual,
          Remarks: r.Remarks || '',
        };
      });

    const ranges = projectIds
      .map((id) =>
        getProjectDateInfo(
          id,
          filteredRows.find((r) => String(r['Project Id'] || '').trim() === id) || null,
          budgetProjectDateMapping,
          funderProjectMapping,
        ),
      )
      .filter((x) => x.startRaw || x.endRaw);

    const startTimes = ranges.map((x) => x.startDate.getTime()).filter((t) => t > 0);
    const endTimes = ranges.map((x) => x.endDate.getTime()).filter((t) => t > 0);
    const periodStart = startTimes.length ? new Date(Math.min(...startTimes)) : null;
    const periodEnd = endTimes.length ? new Date(Math.max(...endTimes)) : null;

    const projectName =
      filterState.projectName.length > 0
        ? filterState.projectName.join(', ')
        : Array.from(new Set(rows.map((x) => x['Project Name']).filter(Boolean))).join(', ') ||
          'All Projects';

    const ytdRange = `${formatMonthYear(parseDDMMYY(filterState.monthFrom)) || filterState.monthFrom} to ${
      formatMonthYear(parseDDMMYY(filterState.monthTo)) || filterState.monthTo
    }`;

    const periodText = `${periodStart ? formatMonthYear(periodStart) : 'N/A'} to ${
      periodEnd ? formatMonthYear(periodEnd) : 'N/A'
    }`;

    // Sums
    const sums = {
      ytdBudget: 0,
      annualBudget: 0,
      ytdActual: 0,
      annualActual: 0,
      ytdVariance: 0,
      annualVariance: 0,
      months: {} as Record<string, { budget: number; actual: number }>,
    };
    months.forEach((m) => {
      sums.months[m.label] = { budget: 0, actual: 0 };
    });

    rows.forEach((r) => {
      sums.ytdBudget += r['YTD Budget'];
      sums.annualBudget += r['Annual Budget'];
      sums.ytdActual += r['Total YTD Actual'];
      sums.annualActual += r['Total Annual Actual'];
      sums.ytdVariance += r['Total YTD Variance'];
      sums.annualVariance += r['Total Annual Variance'];
      months.forEach((m) => {
        sums.months[m.label].budget += r.monthValues[m.label]?.budget || 0;
        sums.months[m.label].actual += r.monthValues[m.label]?.actual || 0;
      });
    });

    const ytdUtil = sums.ytdBudget > 0 ? (sums.ytdActual / sums.ytdBudget) * 100 : 0;
    const annUtil = sums.annualBudget > 0 ? (sums.annualActual / sums.annualBudget) * 100 : 0;

    return { rows, projectName, periodText, ytdRange, sums, ytdUtil, annUtil };
  }, [
    filteredRows,
    searchQuery,
    activeMonths,
    monthColumns,
    months,
    projectIds,
    budgetProjectDateMapping,
    funderProjectMapping,
    filterState.projectName,
    filterState.monthFrom,
    filterState.monthTo,
  ]);

  const buildMatrixAoa = (): unknown[][] => {
    const headers = [
      ...STATIC_HEADS,
      ...months.flatMap((m) => [`${m.label} Budget`, `${m.label} Actual`]),
      'YTD Budget',
      'Annual Budget',
      'Total YTD Actual',
      'Total Annual Actual',
      'Total YTD Variance',
      'Total Annual Variance',
      'Remarks',
    ];
    const aoa: unknown[][] = [
      ['PROJECT BUDGET vs ACTUAL REPORT'],
      ['Project Name :', model.projectName],
      ['Project Period:', model.periodText],
      ['Year-to-Date (YTD):', model.ytdRange],
      [],
      headers,
    ];
    model.rows.forEach((r) => {
      aoa.push([
        ...STATIC_HEADS.map((h) => r[h]),
        ...months.flatMap((m) => [
          r.monthValues[m.label]?.budget || 0,
          r.monthValues[m.label]?.actual || 0,
        ]),
        r['YTD Budget'],
        r['Annual Budget'],
        r['Total YTD Actual'],
        r['Total Annual Actual'],
        r['Total YTD Variance'],
        r['Total Annual Variance'],
        r.Remarks,
      ]);
    });
    const grandRow: unknown[] = new Array(STATIC_HEADS.length).fill('');
    grandRow[0] = 'Grand Total';
    months.forEach((m) => {
      grandRow.push(
        model.sums.months[m.label]?.budget || 0,
        model.sums.months[m.label]?.actual || 0,
      );
    });
    grandRow.push(
      model.sums.ytdBudget,
      model.sums.annualBudget,
      model.sums.ytdActual,
      model.sums.annualActual,
      model.sums.ytdVariance,
      model.sums.annualVariance,
      '',
    );
    aoa.push(grandRow);

    const utilRow: unknown[] = new Array(headers.length).fill('');
    utilRow[0] = 'Utilization % :';
    utilRow[headers.indexOf('Total YTD Variance')] = `${model.ytdUtil.toFixed(1)}%`;
    utilRow[headers.indexOf('Total Annual Variance')] = `${model.annUtil.toFixed(1)}%`;
    aoa.push(utilRow);
    return aoa;
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3">
        <h5 className="fw-bold mb-1">Project Budget vs Actual Report</h5>
        <div className="small text-muted">
          <strong>Project Name:</strong> <span className="text-dark">{model.projectName}</span> ·{' '}
          <strong>Project Period:</strong> <span className="text-dark">{model.periodText}</span> ·{' '}
          <strong>YTD:</strong> <span className="text-dark">{model.ytdRange}</span>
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
        searchPlaceholder="Search any field in Budget vs Actual..."
        reportTitle="Budget vs Actual Filters"
        onExportExcel={() =>
          downloadAoaToExcel(buildMatrixAoa(), 'Project_Budget_vs_Actual_Report.xlsx', 'Budget vs Actual', 5)
        }
        onExportCsv={() =>
          downloadAoaToCsv(buildMatrixAoa().slice(5), 'Project_Budget_vs_Actual_Report.csv')
        }
        onExportPdf={() => {
          const pdfHeaders = [
            'Project Id',
            'Category Id',
            'Category Name',
            'Budget Line',
            'YTD Budget',
            'YTD Actual',
            'YTD Variance',
            'Annual Budget',
            'Annual Actual',
            'Annual Variance',
          ];
          downloadRowsToPdf(
            'PROJECT BUDGET vs ACTUAL REPORT',
            [
              `Project Name: ${model.projectName}`,
              `Project Period: ${model.periodText} | YTD: ${model.ytdRange}`,
            ],
            pdfHeaders,
            model.rows.map((r) => [
              r['Project Id'],
              r['Category Id'],
              r['Category Name'],
              r['Budget Line'],
              formatINR(r['YTD Budget']),
              formatINR(r['Total YTD Actual']),
              formatINR(r['Total YTD Variance']),
              formatINR(r['Annual Budget']),
              formatINR(r['Total Annual Actual']),
              formatINR(r['Total Annual Variance']),
            ]),
            'Project_Budget_vs_Actual_Report.pdf',
          );
        }}
        onPrint={() => window.print()}
        onExportEmail={() =>
          onEmailExport({
            subject: `Project Budget vs Actual Report: ${model.projectName}`,
            body: [
              'PROJECT BUDGET vs ACTUAL REPORT',
              `Project Name: ${model.projectName}`,
              `Project Period: ${model.periodText}`,
              `YTD Window: ${model.ytdRange}`,
              '',
              `YTD Budget: ${formatINR(model.sums.ytdBudget)} | YTD Actual: ${formatINR(model.sums.ytdActual)} | YTD Variance: ${formatINR(model.sums.ytdVariance)} (${formatPct1(model.ytdUtil)})`,
              `Annual Budget: ${formatINR(model.sums.annualBudget)} | Annual Actual: ${formatINR(model.sums.annualActual)} | Annual Variance: ${formatINR(model.sums.annualVariance)} (${formatPct1(model.annUtil)})`,
            ].join('\n'),
          })
        }
      />

      <div className="mb-card p-2">
        <div className="mb-table-scroll">
          <table className="table table-sm table-bordered table-hover mb-report-table">
            <thead>
              <tr>
                {STATIC_HEADS.map((h) => (
                  <th key={h} rowSpan={2} className="align-middle">
                    {h}
                  </th>
                ))}
                {months.map((m) => (
                  <th key={m.label} colSpan={2} className="text-center">
                    {m.label}
                  </th>
                ))}
                <th rowSpan={2} className="align-middle text-end mb-ytd-cell">
                  YTD Budget
                </th>
                <th rowSpan={2} className="align-middle text-end">
                  Annual Budget
                </th>
                <th rowSpan={2} className="align-middle text-end mb-ytd-cell">
                  Total YTD Actual
                </th>
                <th rowSpan={2} className="align-middle text-end">
                  Total Annual Actual
                </th>
                <th rowSpan={2} className="align-middle text-end mb-ytd-var-cell">
                  Total YTD Variance
                </th>
                <th rowSpan={2} className="align-middle text-end mb-annual-var-cell">
                  Total Annual Variance
                </th>
                <th rowSpan={2} className="align-middle">
                  Remarks
                </th>
              </tr>
              <tr>
                {months.map((m) => (
                  <React.Fragment key={`h2-${m.label}`}>
                    <th className="text-end">Budget</th>
                    <th className="text-end">Actual</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {model.rows.length === 0 ? (
                <tr>
                  <td colSpan={STATIC_HEADS.length + months.length * 2 + 7} className="text-center text-muted py-4">
                    No records match the current report filters or search.
                  </td>
                </tr>
              ) : (
                model.rows.map((row, idx) => (
                  <tr key={`${row['Project Id']}-${row['Category Id']}-${idx}`}>
                    {STATIC_HEADS.map((h) => (
                      <td
                        key={h}
                        className={
                          h === 'Project Id' || h === 'Category Id' || h === 'Funder ID'
                            ? 'font-mono-code'
                            : h === 'Rate'
                              ? 'text-end tabular-nums'
                              : ''
                        }
                      >
                        {String(row[h] ?? '')}
                      </td>
                    ))}
                    {months.map((m) => {
                      const mv = row.monthValues[m.label];
                      return (
                        <React.Fragment key={`${idx}-${m.label}`}>
                          <td className="text-end tabular-nums">
                            {formatNumberIN(mv?.budget || 0)}
                          </td>
                          <td className="text-end tabular-nums">
                            {formatNumberIN(mv?.actual || 0)}
                          </td>
                        </React.Fragment>
                      );
                    })}
                    <td className="text-end tabular-nums mb-ytd-cell">
                      {formatNumberIN(row['YTD Budget'])}
                    </td>
                    <td className="text-end tabular-nums">
                      {formatNumberIN(row['Annual Budget'])}
                    </td>
                    <td className="text-end tabular-nums mb-ytd-cell">
                      {formatNumberIN(row['Total YTD Actual'])}
                    </td>
                    <td className="text-end tabular-nums">
                      {formatNumberIN(row['Total Annual Actual'])}
                    </td>
                    <td
                      className={`text-end fw-bold tabular-nums mb-ytd-var-cell ${
                        row['Total YTD Variance'] < 0 ? 'status-red' : 'status-green'
                      }`}
                    >
                      {formatNumberIN(row['Total YTD Variance'])}
                    </td>
                    <td
                      className={`text-end fw-bold tabular-nums mb-annual-var-cell ${
                        row['Total Annual Variance'] < 0 ? 'status-red' : 'status-green'
                      }`}
                    >
                      {formatNumberIN(row['Total Annual Variance'])}
                    </td>
                    <td>{row.Remarks}</td>
                  </tr>
                ))
              )}
            </tbody>
            {model.rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={STATIC_HEADS.length}>Grand Total</td>
                  {months.map((m) => (
                    <React.Fragment key={`tot-${m.label}`}>
                      <td className="text-end tabular-nums">
                        {formatNumberIN(model.sums.months[m.label]?.budget || 0)}
                      </td>
                      <td className="text-end tabular-nums">
                        {formatNumberIN(model.sums.months[m.label]?.actual || 0)}
                      </td>
                    </React.Fragment>
                  ))}
                  <td className="text-end tabular-nums mb-ytd-cell">
                    {formatNumberIN(model.sums.ytdBudget)}
                  </td>
                  <td className="text-end tabular-nums">
                    {formatNumberIN(model.sums.annualBudget)}
                  </td>
                  <td className="text-end tabular-nums mb-ytd-cell">
                    {formatNumberIN(model.sums.ytdActual)}
                  </td>
                  <td className="text-end tabular-nums">
                    {formatNumberIN(model.sums.annualActual)}
                  </td>
                  <td className="text-end tabular-nums mb-ytd-var-cell">
                    {formatNumberIN(model.sums.ytdVariance)}
                  </td>
                  <td className="text-end tabular-nums mb-annual-var-cell">
                    {formatNumberIN(model.sums.annualVariance)}
                  </td>
                  <td />
                </tr>
                <tr>
                  <td colSpan={STATIC_HEADS.length + months.length * 2}>Utilization % :</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td className="text-end tabular-nums">{formatPct1(model.ytdUtil)}</td>
                  <td className="text-end tabular-nums">{formatPct1(model.annUtil)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
