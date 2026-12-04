import React, { useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import {
  THEME_PALETTES,
  type BudgetDateMeta,
  type BudgetRow,
  type ColorTheme,
  type FunderProjectMeta,
} from '../../types/budget';
import {
  formatINR,
  formatMonthYear,
  formatNumberIN,
  formatPct1,
  parseDDMMYY,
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

interface MonthlySpendingTrendReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
  colorTheme: ColorTheme;
}

export const MonthlySpendingTrendReport: React.FC<MonthlySpendingTrendReportProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  funderProjectMapping,
  onEmailExport,
  colorTheme,
}) => {
  const palette = THEME_PALETTES[colorTheme];
  const {
    filterState,
    setFilterState,
    resetFilters,
    searchQuery,
    setSearchQuery,
    activeMonths,
    processedRows,
  } = useReportFilters(dataset, monthColumns, budgetProjectDateMapping, funderProjectMapping);

  const trendRows = useMemo(() => {
    return activeMonths
      .map((m) => {
        const budget = processedRows.reduce((s, r) => s + (Number(r[`Budget ${m}`]) || 0), 0);
        const actual = processedRows.reduce((s, r) => s + (Number(r[`Actual ${m}`]) || 0), 0);
        const variance = budget - actual;
        const utilization = budget > 0 ? (actual / budget) * 100 : 0;
        return {
          Month: formatMonthYear(parseDDMMYY(m)) || m,
          Budget: budget,
          Actual: actual,
          Variance: variance,
          'Utilization %': utilization,
        };
      })
      .filter((r) => rowMatchesGlobalSearch(r, searchQuery));
  }, [activeMonths, processedRows, searchQuery]);

  const totals = useMemo(() => {
    const budget = trendRows.reduce((s, r) => s + r.Budget, 0);
    const actual = trendRows.reduce((s, r) => s + r.Actual, 0);
    const variance = budget - actual;
    const utilization = budget > 0 ? (actual / budget) * 100 : 0;
    return { budget, actual, variance, utilization };
  }, [trendRows]);

  const headers = ['Month', 'Budget', 'Actual', 'Variance', 'Utilization %'];

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3">
        <h5 className="fw-bold mb-1">Monthly Spending Trend</h5>
        <div className="text-muted small">
          Month-by-month budget vs actual trajectory across the report&apos;s selected period and filters.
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
        searchPlaceholder="Search month or amounts..."
        reportTitle="Monthly Trend Filters"
        onExportExcel={() =>
          downloadRowsToExcel(trendRows, headers, 'Monthly_Spending_Trend.xlsx', 'Monthly Trend')
        }
        onExportCsv={() => downloadRowsToCsv(trendRows, headers, 'Monthly_Spending_Trend.csv')}
        onExportPdf={() =>
          downloadRowsToPdf(
            'Monthly Spending Trend',
            [`Total Budget: ${formatINR(totals.budget)} | Total Actual: ${formatINR(totals.actual)}`],
            headers,
            trendRows.map((r) => [
              r.Month,
              formatINR(r.Budget),
              formatINR(r.Actual),
              formatINR(r.Variance),
              formatPct1(r['Utilization %']),
            ]),
            'Monthly_Spending_Trend.pdf',
          )
        }
        onPrint={() => window.print()}
        onExportEmail={() =>
          onEmailExport({
            subject: 'Magic Bus Monthly Spending Trend Report',
            body: [
              'MONTHLY SPENDING TREND REPORT',
              `Total Period Budget: ${formatINR(totals.budget)}`,
              `Total Period Actual: ${formatINR(totals.actual)}`,
              `Total Period Variance: ${formatINR(totals.variance)}`,
              '',
              ...trendRows.map(
                (r) =>
                  `• ${r.Month}: Budget ${formatINR(r.Budget)} | Actual ${formatINR(r.Actual)} | Variance ${formatINR(r.Variance)} (${formatPct1(r['Utilization %'])})`,
              ),
            ].join('\n'),
          })
        }
      />

      <div className="mb-card p-3">
        <div style={{ position: 'relative', height: '290px', width: '100%' }}>
          <Line
            data={{
              labels: trendRows.map((r) => r.Month),
              datasets: [
                {
                  label: 'Monthly Budget',
                  data: trendRows.map((r) => r.Budget),
                  borderColor: palette.primary,
                  backgroundColor: palette.primary,
                  tension: 0.25,
                  fill: false,
                },
                {
                  label: 'Monthly Actual',
                  data: trendRows.map((r) => r.Actual),
                  borderColor: palette.secondary,
                  backgroundColor: palette.secondary,
                  tension: 0.25,
                  fill: false,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: 'index', intersect: false },
              plugins: { legend: { position: 'top' } },
              scales: {
                y: {
                  beginAtZero: true,
                  ticks: { callback: (v) => formatNumberIN(Number(v)) },
                },
              },
            }}
          />
        </div>
      </div>

      <div className="mb-card p-2">
        <div className="mb-table-scroll">
          <table className="table table-sm table-striped table-hover mb-report-table">
            <thead>
              <tr>
                <th>Month</th>
                <th className="text-end">Budget</th>
                <th className="text-end">Actual</th>
                <th className="text-end">Variance</th>
                <th className="text-center">Utilization %</th>
              </tr>
            </thead>
            <tbody>
              {trendRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-4">
                    No monthly trend data matches the current filters.
                  </td>
                </tr>
              ) : (
                trendRows.map((r) => (
                  <tr key={r.Month}>
                    <td className="fw-semibold">{r.Month}</td>
                    <td className="text-end tabular-nums">{formatINR(r.Budget)}</td>
                    <td className="text-end tabular-nums">{formatINR(r.Actual)}</td>
                    <td
                      className={`text-end fw-bold tabular-nums ${
                        r.Variance < 0 ? 'status-red' : 'status-green'
                      }`}
                    >
                      {formatINR(r.Variance)}
                    </td>
                    <td className="text-center tabular-nums">
                      <span
                        className={`badge ${
                          r['Utilization %'] > 100 ? 'mb-badge-red' : 'mb-badge-green'
                        }`}
                      >
                        {formatPct1(r['Utilization %'])}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {trendRows.length > 0 && (
              <tfoot>
                <tr>
                  <td>Total</td>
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
