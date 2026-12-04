import React, { useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type TooltipItem,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  THEME_PALETTES,
  type BudgetDateMeta,
  type BudgetRow,
  type ColorTheme,
  type DashboardAggregate,
  type FilterState,
  type ProcessedBudgetRow,
} from '../types/budget';
import {
  countActiveFilterSelections,
  formatINR,
  formatMonthYear,
  formatNumberIN,
  formatPct1,
  getQuarterName,
  getRiskCategory,
  getRiskScore,
  getSuggestedAction,
  getUtilizationBadge,
  normalizeCategoryId,
  parseDDMMYY,
  rowMatchesGlobalSearch,
} from '../utils/budgetEngine';
import { FilterPanel } from './FilterPanel';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
);

interface MainDashboardProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  filterState: FilterState;
  onFilterChange: (nextState: FilterState) => void;
  onFilterReset: () => void;
  activeMonths: string[];
  processedRows: ProcessedBudgetRow[];
  aggregate: DashboardAggregate;
  showingAllProjects: boolean;
  colorTheme: ColorTheme;
}

export const MainDashboard: React.FC<MainDashboardProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  filterState,
  onFilterChange,
  onFilterReset,
  activeMonths,
  processedRows,
  aggregate,
  showingAllProjects,
  colorTheme,
}) => {
  const palette = THEME_PALETTES[colorTheme];
  // Hidden by default; displayed only after clicking Smart Filters button
  const [showSmartFilters, setShowSmartFilters] = useState(false);
  const [top10Search, setTop10Search] = useState('');

  const activeFilterCount = useMemo(
    () => countActiveFilterSelections(filterState, monthColumns),
    [filterState, monthColumns],
  );

  const bannerTitle = useMemo(() => {
    if (filterState.projectName.length === 1) return filterState.projectName[0];
    if (filterState.projectName.length > 1) return `${filterState.projectName.length} Projects Selected`;
    if (filterState.projectId.length === 1) return filterState.projectId[0];
    if (filterState.projectId.length > 1) return `${filterState.projectId.length} Projects Selected`;
    return showingAllProjects ? 'All Projects Selected' : 'Listed Projects Selected';
  }, [filterState.projectName, filterState.projectId, showingAllProjects]);

  const ytdBadge = getUtilizationBadge(aggregate.ytdUtilization);
  const annualBadge = getUtilizationBadge(aggregate.annualUtilization);

  // Charts Data
  const displayMonths = useMemo(
    () => activeMonths.map((m) => formatMonthYear(parseDDMMYY(m)) || m),
    [activeMonths],
  );

  const monthlyBudgets = useMemo(
    () => activeMonths.map((m) => aggregate.monthlyBudget[m] || 0),
    [activeMonths, aggregate.monthlyBudget],
  );

  const monthlyActuals = useMemo(
    () => activeMonths.map((m) => aggregate.monthlyActual[m] || 0),
    [activeMonths, aggregate.monthlyActual],
  );

  const { cumBudgets, cumActuals } = useMemo(() => {
    let cb = 0;
    let ca = 0;
    const outB: number[] = [];
    const outA: number[] = [];
    activeMonths.forEach((_, idx) => {
      cb += monthlyBudgets[idx] || 0;
      ca += monthlyActuals[idx] || 0;
      outB.push(cb);
      outA.push(ca);
    });
    return { cumBudgets: outB, cumActuals: outA };
  }, [activeMonths, monthlyBudgets, monthlyActuals]);

  const categoryValues = useMemo(
    () => Array.from(aggregate.categoryTotals.values()).filter((v) => v.value > 0),
    [aggregate.categoryTotals],
  );

  const topUnderspentChartLines = useMemo(
    () =>
      Array.from(aggregate.budgetLineTotals.entries())
        .map(([name, v]) => [name, v.budget - v.actual] as const)
        .filter((item) => item[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
    [aggregate.budgetLineTotals],
  );

  // Top 10 Underspent Table
  const top10UnderspentRows = useMemo(() => {
    const items = processedRows
      .map((r) => {
        const annualBudget = Number(r.AnnualBudgetCalc) || 0;
        const annualActual = Number(r.ActualTotalCalc) || 0;
        const underspent = annualBudget - annualActual;
        const utilization = annualBudget > 0 ? (annualActual / annualBudget) * 100 : 0;
        const riskCategory = getRiskCategory(utilization, underspent);
        const riskScore = getRiskScore(utilization, underspent);
        return {
          row: r,
          annualBudget,
          annualActual,
          underspent,
          utilization,
          riskCategory,
          riskScore,
          suggestedAction: getSuggestedAction(riskCategory),
        };
      })
      .filter((item) => item.underspent > 0)
      .sort((a, b) => b.underspent - a.underspent)
      .slice(0, 10);

    if (!top10Search.trim()) return items;
    return items.filter((item) =>
      rowMatchesGlobalSearch(
        {
          ...item.row,
          riskCategory: item.riskCategory,
          suggestedAction: item.suggestedAction,
          underspent: item.underspent,
        },
        top10Search,
      ),
    );
  }, [processedRows, top10Search]);

  // Quarter-wise Report
  const quarterGroups = useMemo(() => {
    const groups: Array<{
      quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
      months: Array<{
        key: string;
        label: string;
        budget: number;
        actual: number;
        variance: number;
        utilization: number;
      }>;
      qBudget: number;
      qActual: number;
      qVariance: number;
      qUtilization: number;
    }> = [];

    activeMonths.forEach((m) => {
      const dObj = parseDDMMYY(m);
      const qName = getQuarterName(dObj);
      let current = groups[groups.length - 1];
      if (!current || current.quarter !== qName) {
        current = {
          quarter: qName,
          months: [],
          qBudget: 0,
          qActual: 0,
          qVariance: 0,
          qUtilization: 0,
        };
        groups.push(current);
      }
      const b = aggregate.monthlyBudget[m] || 0;
      const a = aggregate.monthlyActual[m] || 0;
      current.months.push({
        key: m,
        label: formatMonthYear(dObj) || m,
        budget: b,
        actual: a,
        variance: b - a,
        utilization: b > 0 ? (a / b) * 100 : 0,
      });
      current.qBudget += b;
      current.qActual += a;
    });

    groups.forEach((g) => {
      g.qVariance = g.qBudget - g.qActual;
      g.qUtilization = g.qBudget > 0 ? (g.qActual / g.qBudget) * 100 : 0;
    });

    const grandBudget = groups.reduce((s, g) => s + g.qBudget, 0);
    const grandActual = groups.reduce((s, g) => s + g.qActual, 0);
    return {
      groups,
      grandBudget,
      grandActual,
      grandVariance: grandBudget - grandActual,
      grandUtilization: grandBudget > 0 ? (grandActual / grandBudget) * 100 : 0,
    };
  }, [activeMonths, aggregate.monthlyBudget, aggregate.monthlyActual]);

  const periodLabel = useMemo(() => {
    const f = formatMonthYear(parseDDMMYY(filterState.monthFrom)) || filterState.monthFrom;
    const t = formatMonthYear(parseDDMMYY(filterState.monthTo)) || filterState.monthTo;
    return f && t ? `${f} – ${t}` : 'All Available Months';
  }, [filterState.monthFrom, filterState.monthTo]);

  return (
    <div className="d-flex flex-column gap-3">
      {/* Dashboard Top Header & Smart Filters Toggle */}
      <div className="mb-card p-3">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h5 className="mb-0 fw-bold text-dark">Executive Financial Overview</h5>
              <span className="badge bg-light text-dark border fw-semibold" style={{ fontSize: '0.73rem' }}>
                {bannerTitle}
              </span>
            </div>
            <div className="text-muted small mt-1">
              Reporting Period: <strong className="text-dark">{periodLabel}</strong> · Scope:{' '}
              <span>{showingAllProjects ? 'All Projects' : 'Listed Active Projects'}</span> · Smart Filters control this Dashboard only.
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                onClick={onFilterReset}
              >
                <RotateCcw size={14} />
                <span>Reset Dashboard Filters</span>
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm d-inline-flex align-items-center gap-2 fw-semibold ${
                showSmartFilters ? 'btn-primary' : 'btn-outline-primary'
              }`}
              onClick={() => setShowSmartFilters((v) => !v)}
              aria-expanded={showSmartFilters}
            >
              <SlidersHorizontal size={15} />
              <span>{showSmartFilters ? 'Hide Smart Filters' : 'Smart Filters'}</span>
              {activeFilterCount > 0 && (
                <span className="badge rounded-pill bg-white text-primary">{activeFilterCount}</span>
              )}
            </button>
          </div>
        </div>

        {/* Smart Filters Drawer (Hidden by default; Dashboard only) */}
        {showSmartFilters && (
          <div className="mt-3 pt-3 border-top">
            <FilterPanel
              dataset={dataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              filterState={filterState}
              onChange={onFilterChange}
              onReset={onFilterReset}
              title="Dashboard Smart Filters (Controls Main Dashboard Only)"
            />
          </div>
        )}
      </div>

      {/* 9 KPI Cards */}
      <div className="row g-2 row-cols-1 row-cols-sm-2 row-cols-lg-5">
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total Projects</div>
            <div className="mb-kpi-value tabular-nums mt-1 text-primary">
              {formatNumberIN(aggregate.projectIds.size)}
            </div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Active in selected period
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total YTD Budget</div>
            <div className="mb-kpi-value tabular-nums mt-1">{formatINR(aggregate.ytdBudget)}</div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              {periodLabel}
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total YTD Actual Spend</div>
            <div className="mb-kpi-value tabular-nums mt-1">{formatINR(aggregate.ytdActual)}</div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Selected months actuals
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total YTD Budget Variance</div>
            <div
              className={`mb-kpi-value tabular-nums mt-1 ${
                aggregate.ytdVariance < 0 ? 'status-red' : 'status-green'
              }`}
            >
              {formatINR(aggregate.ytdVariance)}
            </div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              YTD Budget − YTD Actual
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">YTD Budget Utilization</div>
            <div className="d-flex align-items-center justify-content-between mt-1">
              <span className="mb-kpi-value tabular-nums">{formatPct1(aggregate.ytdUtilization)}</span>
              <span className={`badge ${ytdBadge.toneClass}`}>{ytdBadge.label}</span>
            </div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              YTD Actual ÷ YTD Budget
            </div>
          </div>
        </div>
      </div>

      <div className="row g-2 row-cols-1 row-cols-sm-2 row-cols-lg-4">
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total Annual Budget</div>
            <div className="mb-kpi-value tabular-nums mt-1">{formatINR(aggregate.annualBudget)}</div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Approved annual allocation
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total Annual Actual Spend</div>
            <div className="mb-kpi-value tabular-nums mt-1">{formatINR(aggregate.annualActual)}</div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Total annual expenditure
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Total Annual Variance</div>
            <div
              className={`mb-kpi-value tabular-nums mt-1 ${
                aggregate.annualVariance < 0 ? 'status-red' : 'status-green'
              }`}
            >
              {formatINR(aggregate.annualVariance)}
            </div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Annual Budget − Annual Actual
            </div>
          </div>
        </div>
        <div className="col">
          <div className="mb-kpi-card">
            <div className="mb-kpi-label">Annual Budget Utilization</div>
            <div className="d-flex align-items-center justify-content-between mt-1">
              <span className="mb-kpi-value tabular-nums">
                {formatPct1(aggregate.annualUtilization)}
              </span>
              <span className={`badge ${annualBadge.toneClass}`}>{annualBadge.label}</span>
            </div>
            <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>
              Open PO: {formatINR(aggregate.openPO)}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Charts */}
      <div className="row g-3">
        <div className="col-12 col-lg-6">
          <div className="mb-card p-3 h-100">
            <h6 className="fw-bold text-secondary mb-2" style={{ fontSize: '0.84rem' }}>
              Monthly Budget vs Actual Spend
            </h6>
            <div className="mb-chart-box">
              <Bar
                data={{
                  labels: displayMonths,
                  datasets: [
                    {
                      label: 'Monthly Budget',
                      data: monthlyBudgets,
                      backgroundColor: palette.primary,
                      borderRadius: 4,
                    },
                    {
                      label: 'Monthly Actual',
                      data: monthlyActuals,
                      backgroundColor: palette.secondary,
                      borderRadius: 4,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11 } } },
                  },
                  scales: {
                    y: {
                      beginAtZero: true,
                      ticks: {
                        callback: (val) => formatNumberIN(Number(val)),
                      },
                    },
                  },
                }}
              />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="mb-card p-3 h-100">
            <h6 className="fw-bold text-secondary mb-2" style={{ fontSize: '0.84rem' }}>
              Cumulative Budget vs Actual Trend
            </h6>
            <div className="mb-chart-box">
              <Line
                data={{
                  labels: displayMonths,
                  datasets: [
                    {
                      label: 'Cumulative Budget',
                      data: cumBudgets,
                      borderColor: palette.primary,
                      backgroundColor: palette.primary,
                      fill: false,
                      tension: 0.3,
                    },
                    {
                      label: 'Cumulative Actual',
                      data: cumActuals,
                      borderColor: palette.cumulativeBudget,
                      backgroundColor: palette.cumulativeBudget,
                      fill: false,
                      tension: 0.3,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                      callbacks: {
                        afterBody: (items: TooltipItem<'line'>[]) => {
                          if (!items.length) return '';
                          const idx = items[0].dataIndex;
                          return `Monthly Budget: ${formatINR(monthlyBudgets[idx] || 0)}\nMonthly Actual: ${formatINR(monthlyActuals[idx] || 0)}`;
                        },
                      },
                    },
                  },
                  scales: {
                    y: {
                      beginAtZero: true,
                      ticks: {
                        callback: (val) => formatNumberIN(Number(val)),
                      },
                    },
                  },
                }}
              />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-5">
          <div className="mb-card p-3 h-100">
            <h6 className="fw-bold text-secondary mb-2" style={{ fontSize: '0.84rem' }}>
              Annual Budget Allocation by Category
            </h6>
            <div className="mb-chart-box">
              <Doughnut
                data={{
                  labels: categoryValues.slice(0, 12).map((v) => v.label),
                  datasets: [
                    {
                      data: categoryValues.slice(0, 12).map((v) => v.value),
                      backgroundColor: [
                        palette.primary,
                        palette.secondary,
                        palette.cumulativeBudget,
                        '#2371b8',
                        '#009ca6',
                        '#4a90a4',
                        '#e0b44c',
                        '#5b7083',
                        '#1d6b47',
                        '#8ca3b5',
                        '#64748b',
                        '#94a3b8',
                      ],
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: {
                      position: 'right',
                      labels: { boxWidth: 10, font: { size: 10 } },
                    },
                  },
                }}
              />
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-7">
          <div className="mb-card p-3 h-100">
            <h6 className="fw-bold text-secondary mb-2" style={{ fontSize: '0.84rem' }}>
              Top 10 Underspent Budget Lines (Annual Variance)
            </h6>
            <div className="mb-chart-box">
              <Bar
                data={{
                  labels: topUnderspentChartLines.map((x) => x[0]),
                  datasets: [
                    {
                      label: 'Annual Underspent Amount (₹)',
                      data: topUnderspentChartLines.map((x) => x[1]),
                      backgroundColor: palette.primary,
                      borderRadius: 4,
                    },
                  ],
                }}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: {
                      beginAtZero: true,
                      ticks: {
                        callback: (val) => formatNumberIN(Number(val)),
                      },
                    },
                  },
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Top 10 Underspent Budget Lines & Risk Analysis */}
      <div className="mb-card p-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div>
            <h6 className="fw-bold mb-0">Top 10 Underspent Budget Lines & Risk Analysis</h6>
            <div className="text-muted small">Sorted by largest unutilized annual budget balance</div>
          </div>
          <div className="input-group input-group-sm" style={{ maxWidth: '280px' }}>
            <span className="input-group-text bg-light">
              <Search size={13} className="text-muted" />
            </span>
            <input
              type="text"
              className="form-control"
              placeholder="Search top 10 lines..."
              value={top10Search}
              onChange={(e) => setTop10Search(e.target.value)}
            />
            {top10Search && (
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setTop10Search('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="mb-table-scroll">
          <table className="table table-sm table-hover mb-report-table">
            <thead>
              <tr>
                <th className="text-center">#</th>
                <th>Funder Name</th>
                <th>Project Id</th>
                <th>Project Name</th>
                <th>Category Id</th>
                <th>Budget Line</th>
                <th className="text-end">Annual Budget</th>
                <th className="text-end">Annual Actual</th>
                <th className="text-end">Underspent</th>
                <th className="text-center">Util %</th>
                <th className="text-center">Risk Category</th>
                <th className="text-end">Risk Score</th>
                <th>Suggested Action</th>
              </tr>
            </thead>
            <tbody>
              {top10UnderspentRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="text-center text-muted py-4">
                    {dataset.length === 0
                      ? 'Load Google Drive or Local Excel files to view Top 10 Underspent Budget Lines.'
                      : 'No underspent budget lines match the current filter/search.'}
                  </td>
                </tr>
              ) : (
                top10UnderspentRows.map((item, idx) => {
                  const badgeTone =
                    item.riskCategory === 'Underutilization Risk'
                      ? 'mb-badge-blue'
                      : item.riskCategory === 'Medium Risk'
                        ? 'mb-badge-amber'
                        : 'mb-badge-green';
                  return (
                    <tr key={`${item.row['Project Id']}-${item.row['Category Id']}-${idx}`}>
                      <td className="text-center fw-bold tabular-nums">{idx + 1}</td>
                      <td>{item.row['Funder Name']}</td>
                      <td className="font-mono-code">{item.row['Project Id']}</td>
                      <td>{item.row['Project Name']}</td>
                      <td className="font-mono-code">{normalizeCategoryId(item.row['Category Id'])}</td>
                      <td>{item.row['Budget Line']}</td>
                      <td className="text-end tabular-nums">{formatINR(item.annualBudget)}</td>
                      <td className="text-end tabular-nums">{formatINR(item.annualActual)}</td>
                      <td className="text-end status-green fw-bold tabular-nums">
                        {formatINR(item.underspent)}
                      </td>
                      <td className="text-center">
                        <span className="badge mb-badge-green tabular-nums">
                          {formatPct1(item.utilization)}
                        </span>
                      </td>
                      <td className="text-center">
                        <span className={`badge ${badgeTone}`}>{item.riskCategory}</span>
                      </td>
                      <td className="text-end fw-bold tabular-nums">{item.riskScore}</td>
                      <td className="small text-muted">{item.suggestedAction}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quarter-wise Report */}
      <div className="mb-card p-3">
        <h6 className="fw-bold mb-2">Quarter-wise Budget vs Actual Performance (Indian FY)</h6>
        <div className="mb-table-scroll">
          <table className="table table-sm table-hover mb-report-table">
            <thead>
              <tr>
                <th>Quarter</th>
                <th>Month</th>
                <th className="text-end">Budget</th>
                <th className="text-end">Actual</th>
                <th className="text-end">Variance</th>
                <th className="text-center">Utilization %</th>
              </tr>
            </thead>
            <tbody>
              {quarterGroups.groups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center text-muted py-4">
                    No monthly columns loaded yet.
                  </td>
                </tr>
              ) : (
                quarterGroups.groups.map((qGroup, gIdx) => (
                  <React.Fragment key={`${qGroup.quarter}-${gIdx}`}>
                    {qGroup.months.map((m) => (
                      <tr key={m.key}>
                        <td className="text-muted ps-3">{qGroup.quarter}</td>
                        <td>{m.label}</td>
                        <td className="text-end tabular-nums">{formatINR(m.budget)}</td>
                        <td className="text-end tabular-nums">{formatINR(m.actual)}</td>
                        <td
                          className={`text-end fw-bold tabular-nums ${
                            m.variance < 0 ? 'status-red' : 'status-green'
                          }`}
                        >
                          {formatINR(m.variance)}
                        </td>
                        <td className="text-center">
                          <span
                            className={`badge tabular-nums ${
                              m.utilization > 100 ? 'mb-badge-red' : 'mb-badge-green'
                            }`}
                          >
                            {formatPct1(m.utilization)}
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr className="table-light fw-bold">
                      <td>{qGroup.quarter} Total</td>
                      <td>—</td>
                      <td className="text-end tabular-nums">{formatINR(qGroup.qBudget)}</td>
                      <td className="text-end tabular-nums">{formatINR(qGroup.qActual)}</td>
                      <td
                        className={`text-end tabular-nums ${
                          qGroup.qVariance < 0 ? 'status-red' : 'status-green'
                        }`}
                      >
                        {formatINR(qGroup.qVariance)}
                      </td>
                      <td className="text-center">
                        <span
                          className={`badge tabular-nums ${
                            qGroup.qUtilization > 100 ? 'mb-badge-red' : 'mb-badge-green'
                          }`}
                        >
                          {formatPct1(qGroup.qUtilization)}
                        </span>
                      </td>
                    </tr>
                  </React.Fragment>
                ))
              )}
            </tbody>
            {quarterGroups.groups.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>Grand Total</td>
                  <td className="text-end tabular-nums">{formatINR(quarterGroups.grandBudget)}</td>
                  <td className="text-end tabular-nums">{formatINR(quarterGroups.grandActual)}</td>
                  <td
                    className={`text-end tabular-nums ${
                      quarterGroups.grandVariance < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(quarterGroups.grandVariance)}
                  </td>
                  <td className="text-center">
                    <span
                      className={`badge tabular-nums ${
                        quarterGroups.grandUtilization > 100 ? 'mb-badge-red' : 'mb-badge-green'
                      }`}
                    >
                      {formatPct1(quarterGroups.grandUtilization)}
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
