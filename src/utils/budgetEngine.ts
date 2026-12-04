import type {
  BudgetDateMeta,
  BudgetRow,
  DashboardAggregate,
  FilterFieldKey,
  FilterState,
  FilterStateProp,
  FunderProjectMeta,
  ProcessedBudgetRow,
  ProjectDateInfo,
} from '../types/budget';

export const FILTER_FIELD_MAP: Array<{
  prop: FilterStateProp;
  key: FilterFieldKey;
  label: string;
}> = [
  { prop: 'region', key: 'Region', label: 'Region' },
  { prop: 'programType', key: 'Program Type', label: 'Program Type' },
  { prop: 'funder', key: 'Funder Name', label: 'Funder Name' },
  { prop: 'projectId', key: 'Project Id', label: 'Project Id' },
  { prop: 'projectName', key: 'Project Name', label: 'Project Name' },
  { prop: 'broadCategory', key: 'Broad Category', label: 'Broad Category' },
  { prop: 'category', key: 'Category Name', label: 'Category Name' },
  { prop: 'budgetLine', key: 'Budget Line', label: 'Budget Line' },
];

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumberIN(value: number | string | null | undefined): string {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatPct1(value: number | null | undefined): string {
  return `${(Number(value) || 0).toFixed(1)}%`;
}

export function formatPct2(value: number | null | undefined): string {
  return `${(Number(value) || 0).toFixed(2)}%`;
}

export function normalizeCategoryId(value: unknown): string {
  return String(value ?? '').trim();
}

export function getCategoryKey(row: Partial<BudgetRow>): string;
export function getCategoryKey(projectId: unknown, categoryId: unknown): string;
export function getCategoryKey(
  rowOrProjectId: Partial<BudgetRow> | unknown,
  categoryIdValue: unknown = null,
): string {
  if (typeof rowOrProjectId === 'object' && rowOrProjectId !== null) {
    const r = rowOrProjectId as Partial<BudgetRow>;
    return `${String(r['Project Id'] ?? '').trim()}||${normalizeCategoryId(r['Category Id'])}`;
  }
  return `${String(rowOrProjectId ?? '').trim()}||${normalizeCategoryId(categoryIdValue)}`;
}

export function parseDDMMYY(dateStr: unknown): Date {
  if (dateStr === null || dateStr === undefined || dateStr === '') return new Date(0);
  if (dateStr instanceof Date) {
    return Number.isNaN(dateStr.getTime())
      ? new Date(0)
      : new Date(dateStr.getFullYear(), dateStr.getMonth(), dateStr.getDate());
  }
  if (typeof dateStr === 'number' && Number.isFinite(dateStr) && dateStr > 20000 && dateStr < 80000) {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(epoch.getTime() + dateStr * 86400000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  const cleanStr = String(dateStr).trim();
  if (!cleanStr) return new Date(0);

  let m = cleanStr.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    const month = Number(m[2]) - 1;
    const day = Number(m[1]);
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
      ? d
      : new Date(0);
  }

  m = cleanStr.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
      ? d
      : new Date(0);
  }

  m = cleanStr.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\s'’\-\/]?(\d{2,4})$/i);
  if (m) {
    let year = Number(m[2]);
    if (year < 100) year += 2000;
    const monthMap: Record<string, number> = {
      jan: 0,
      feb: 1,
      mar: 2,
      apr: 3,
      may: 4,
      jun: 5,
      jul: 6,
      aug: 7,
      sep: 8,
      oct: 9,
      nov: 10,
      dec: 11,
    };
    return new Date(year, monthMap[m[1].toLowerCase()], 1);
  }

  const parsed = Date.parse(cleanStr);
  if (Number.isNaN(parsed)) return new Date(0);
  const pd = new Date(parsed);
  return new Date(pd.getFullYear(), pd.getMonth(), pd.getDate());
}

export function formatMonthYear(dateObj: Date | null | undefined): string {
  if (!dateObj || Number.isNaN(dateObj.getTime()) || dateObj.getTime() === 0) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[dateObj.getMonth()];
  const y = String(dateObj.getFullYear()).slice(-2);
  return `${m}'${y}`;
}

export function getProjectDateInfo(
  projectId: string,
  row: Partial<BudgetRow> | null,
  budgetProjectDateMapping: Map<string, BudgetDateMeta>,
  funderProjectMapping: Map<string, FunderProjectMeta>,
): ProjectDateInfo {
  const id = String(projectId || '').trim();
  const mappedBudget = budgetProjectDateMapping.get(id);
  const mappedFunder = funderProjectMapping.get(id);
  const startRaw =
    (mappedBudget?.startDate ?? '') ||
    (mappedFunder?.startDate ?? '') ||
    (row?.['Projected Start Date'] ?? '');
  const endRaw =
    (mappedBudget?.endDate ?? '') ||
    (mappedFunder?.endDate ?? '') ||
    (row?.['Projected End Date'] ?? '');

  return {
    startDate: parseDDMMYY(startRaw),
    endDate: parseDDMMYY(endRaw),
    startRaw: String(startRaw ?? ''),
    endRaw: String(endRaw ?? ''),
  };
}

export function getReportingPeriodBounds(
  monthFrom: string,
  monthTo: string,
): { fromDate: Date; toDate: Date } | null {
  const fromMonth = parseDDMMYY(monthFrom);
  const toMonth = parseDDMMYY(monthTo);
  if (!fromMonth.getTime() || !toMonth.getTime()) return null;

  const fromDate = new Date(fromMonth.getFullYear(), fromMonth.getMonth(), 1);
  const toDate = new Date(toMonth.getFullYear(), toMonth.getMonth() + 1, 0, 23, 59, 59, 999);
  return fromDate <= toDate ? { fromDate, toDate } : null;
}

export function projectOverlapsReportingPeriod(
  projectId: string,
  row: Partial<BudgetRow> | null,
  monthFrom: string,
  monthTo: string,
  budgetProjectDateMapping: Map<string, BudgetDateMeta>,
  funderProjectMapping: Map<string, FunderProjectMeta>,
): boolean {
  const bounds = getReportingPeriodBounds(monthFrom, monthTo);
  if (!bounds) return true;

  const info = getProjectDateInfo(projectId, row, budgetProjectDateMapping, funderProjectMapping);
  if (!info.startDate.getTime() || !info.endDate.getTime()) return false;

  const projectStart = new Date(
    info.startDate.getFullYear(),
    info.startDate.getMonth(),
    info.startDate.getDate(),
    0,
    0,
    0,
    0,
  );
  const projectEnd = new Date(
    info.endDate.getFullYear(),
    info.endDate.getMonth(),
    info.endDate.getDate(),
    23,
    59,
    59,
    999,
  );

  return projectStart <= bounds.toDate && projectEnd >= bounds.fromDate;
}

export function getDefaultFinancialYearMonths(
  monthColumns: string[],
  referenceDate: Date = new Date(),
): { from: string; to: string } {
  if (!monthColumns.length) return { from: '', to: '' };
  const currentYear = referenceDate.getFullYear();
  const currentMonthIndex = referenceDate.getMonth();
  const fyStartYear = currentMonthIndex < 3 ? currentYear - 1 : currentYear;

  let bestFrom = monthColumns[0];
  let bestTo = monthColumns[monthColumns.length - 1];
  let minFromDiff = Infinity;
  let minToDiff = Infinity;

  const targetFromDate = new Date(fyStartYear, 3, 1);
  const targetToDate = new Date(currentYear, currentMonthIndex, 1);

  monthColumns.forEach((m) => {
    const d = parseDDMMYY(m);
    if (d && !Number.isNaN(d.getTime()) && d.getTime() > 0) {
      const diffFrom = Math.abs(d.getTime() - targetFromDate.getTime());
      if (diffFrom < minFromDiff) {
        minFromDiff = diffFrom;
        bestFrom = m;
      }
      const diffTo = Math.abs(d.getTime() - targetToDate.getTime());
      if (diffTo < minToDiff) {
        minToDiff = diffTo;
        bestTo = m;
      }
    }
  });

  return { from: bestFrom, to: bestTo };
}

export function createDefaultFilterState(
  monthColumns: string[],
  referenceDate: Date = new Date(),
): FilterState {
  const { from, to } = getDefaultFinancialYearMonths(monthColumns, referenceDate);
  return {
    monthFrom: from,
    monthTo: to,
    region: [],
    programType: [],
    funder: [],
    projectId: [],
    projectName: [],
    broadCategory: [],
    category: [],
    budgetLine: [],
  };
}

export function countActiveFilterSelections(state: FilterState, monthColumns: string[]): number {
  const defaults = getDefaultFinancialYearMonths(monthColumns);
  let count = 0;
  if (monthColumns.length && state.monthFrom && state.monthFrom !== defaults.from) count++;
  if (monthColumns.length && state.monthTo && state.monthTo !== defaults.to) count++;
  FILTER_FIELD_MAP.forEach(({ prop }) => {
    if (state[prop].length > 0) count += state[prop].length;
  });
  return count;
}

export function getActiveSelectedMonths(
  monthColumns: string[],
  monthFrom: string,
  monthTo: string,
): string[] {
  const fromIdx = monthColumns.indexOf(monthFrom);
  const toIdx = monthColumns.indexOf(monthTo);
  if (fromIdx === -1 || toIdx === -1 || fromIdx > toIdx) return monthColumns;
  return monthColumns.slice(fromIdx, toIdx + 1);
}

export function getUniqueValues(dataset: BudgetRow[], key: FilterFieldKey): string[] {
  const set = new Set<string>();
  for (const item of dataset) {
    const val = String(item[key] ?? '').trim();
    if (val) set.add(val);
  }
  return Array.from(set).sort();
}

export function getCascadingFilterOptions(
  dataset: BudgetRow[],
  state: FilterState,
): Record<FilterStateProp, string[]> {
  const options = {} as Record<FilterStateProp, string[]>;

  FILTER_FIELD_MAP.forEach((target) => {
    const subset = dataset.filter((row) => {
      for (const other of FILTER_FIELD_MAP) {
        if (other.prop === target.prop) continue;
        // Linked Project Id <-> Project Name pair never prunes each other
        const isProjectPair =
          (target.prop === 'projectName' && other.prop === 'projectId') ||
          (target.prop === 'projectId' && other.prop === 'projectName');
        if (isProjectPair) continue;

        const selected = state[other.prop];
        if (selected.length > 0) {
          const val = String(row[other.key] ?? '').trim();
          if (!selected.includes(val)) return false;
        }
      }
      return true;
    });
    options[target.prop] = getUniqueValues(subset, target.key);
  });

  return options;
}

export function applyFilterChangeWithCascade(
  dataset: BudgetRow[],
  prevState: FilterState,
  changedField: keyof FilterState,
  nextValue: string | string[],
  monthColumns: string[],
  budgetProjectDateMapping: Map<string, BudgetDateMeta>,
): FilterState {
  const next: FilterState = {
    ...prevState,
    [changedField]: Array.isArray(nextValue) ? nextValue.slice() : String(nextValue || ''),
  };

  // Exact Project Name auto-selection behavior from legacy dashboard
  if (changedField === 'projectName') {
    const selectedNames = next.projectName.map((v) => String(v).trim()).filter(Boolean);
    if (selectedNames.length > 0) {
      const projectRows = dataset.filter((row) =>
        selectedNames.includes(String(row['Project Name'] || '').trim()),
      );

      next.projectId = Array.from(
        new Set(projectRows.map((r) => String(r['Project Id'] || '').trim()).filter(Boolean)),
      );
      next.region = Array.from(
        new Set(projectRows.map((r) => String(r.Region || '').trim()).filter(Boolean)),
      );
      next.programType = Array.from(
        new Set(projectRows.map((r) => String(r['Program Type'] || '').trim()).filter(Boolean)),
      );
      next.funder = Array.from(
        new Set(projectRows.map((r) => String(r['Funder Name'] || '').trim()).filter(Boolean)),
      );

      const selectedStartDates = next.projectId
        .map((pid) => budgetProjectDateMapping.get(pid)?.startDate)
        .map(parseDDMMYY)
        .filter((d) => d && !Number.isNaN(d.getTime()) && d.getTime() > 0);

      if (selectedStartDates.length > 0) {
        const earliest = new Date(Math.min(...selectedStartDates.map((d) => d.getTime())));
        const startMonth = monthColumns.find((m) => {
          const d = parseDDMMYY(m);
          return (
            d &&
            d.getFullYear() === earliest.getFullYear() &&
            d.getMonth() === earliest.getMonth()
          );
        });
        if (startMonth) next.monthFrom = startMonth;
      }

      const now = new Date();
      const presentMonth = monthColumns.find((m) => {
        const d = parseDDMMYY(m);
        return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      });
      if (presentMonth) next.monthTo = presentMonth;
    }
  }

  // Retain valid selections against cascading options (while never discarding valid Project Name/ID)
  const cascadeOptions = getCascadingFilterOptions(dataset, next);
  FILTER_FIELD_MAP.forEach(({ prop, key }) => {
    if (prop === 'projectName' || prop === 'projectId') {
      const allValid = new Set(getUniqueValues(dataset, key));
      next[prop] = next[prop].filter((v) => allValid.has(String(v).trim()));
    } else {
      const allowed = new Set(cascadeOptions[prop]);
      next[prop] = next[prop].filter((v) => allowed.has(String(v).trim()));
    }
  });

  return next;
}

export function filterDataset(
  dataset: BudgetRow[],
  state: FilterState,
  budgetProjectDateMapping: Map<string, BudgetDateMeta>,
  funderProjectMapping: Map<string, FunderProjectMeta>,
): BudgetRow[] {
  if (!dataset.length) return [];

  return dataset.filter((item) => {
    if (state.region.length && !state.region.includes(String(item.Region ?? '').trim())) return false;
    if (state.programType.length && !state.programType.includes(String(item['Program Type'] ?? '').trim()))
      return false;
    if (state.funder.length && !state.funder.includes(String(item['Funder Name'] ?? '').trim())) return false;
    if (state.projectId.length && !state.projectId.includes(String(item['Project Id'] ?? '').trim()))
      return false;
    if (state.projectName.length && !state.projectName.includes(String(item['Project Name'] ?? '').trim()))
      return false;
    if (state.broadCategory.length && !state.broadCategory.includes(String(item['Broad Category'] ?? '').trim()))
      return false;
    if (state.category.length && !state.category.includes(String(item['Category Name'] ?? '').trim()))
      return false;
    if (state.budgetLine.length && !state.budgetLine.includes(String(item['Budget Line'] ?? '').trim()))
      return false;

    return projectOverlapsReportingPeriod(
      String(item['Project Id'] ?? ''),
      item,
      state.monthFrom,
      state.monthTo,
      budgetProjectDateMapping,
      funderProjectMapping,
    );
  });
}

export function computeProcessedRows(
  rows: BudgetRow[],
  activeMonths: string[],
): ProcessedBudgetRow[] {
  return rows.map((row) => {
    let periodBudget = 0;
    let periodActual = 0;

    for (const m of activeMonths) {
      periodBudget += Number(row[`Budget ${m}`]) || 0;
      periodActual += Number(row[`Actual ${m}`]) || 0;
    }

    const annual = Number(row['Annual Budget']) || 0;
    const actualAnnual = Number(row['Actual Total']) || 0;
    const varianceAnnual = annual - actualAnnual;
    const utilizationAnnual = annual > 0 ? (actualAnnual / annual) * 100 : 0;

    const variancePeriod = periodBudget - periodActual;
    const utilizationPeriod = periodBudget > 0 ? (periodActual / periodBudget) * 100 : 0;
    const openPO =
      Number(
        row['Total Open PO Value'] ??
          row['Open PO Value'] ??
          row['Open PO'] ??
          row['OpenPO'] ??
          0,
      ) || 0;

    return {
      ...row,
      AnnualBudgetCalc: annual,
      ActualTotalCalc: actualAnnual,
      VarianceAnnual: varianceAnnual,
      UtilizationAnnual: utilizationAnnual,
      YTDBudgetCalc: periodBudget,
      YTDActualCalc: periodActual,
      YTDVariance: variancePeriod,
      YTDUtilization: utilizationPeriod,
      OpenPOVal: openPO,
    };
  });
}

export function buildDashboardAggregate(
  rows: BudgetRow[],
  activeMonths: string[],
): DashboardAggregate {
  const projectIds = new Set<string>();
  const monthlyBudget: Record<string, number> = {};
  const monthlyActual: Record<string, number> = {};
  const categoryTotals = new Map<string, { label: string; value: number }>();
  const budgetLineTotals = new Map<string, { budget: number; actual: number }>();
  let ytdBudget = 0;
  let ytdActual = 0;
  let annualBudget = 0;
  let annualActual = 0;
  let openPO = 0;

  activeMonths.forEach((m) => {
    monthlyBudget[m] = 0;
    monthlyActual[m] = 0;
  });

  for (const row of rows) {
    const projectId = String(row['Project Id'] ?? row.ProjectID ?? '').trim();
    if (projectId) projectIds.add(projectId);

    const annual = Number(row['Annual Budget']) || 0;
    const actualAnnual = Number(row['Actual Total']) || 0;
    const poVal =
      Number(
        row['Total Open PO Value'] ??
          row['Open PO Value'] ??
          row['Open PO'] ??
          row.OpenPO ??
          0,
      ) || 0;
    annualBudget += annual;
    annualActual += actualAnnual;
    openPO += poVal;

    let periodBudget = 0;
    let periodActual = 0;
    for (const m of activeMonths) {
      const b = Number(row[`Budget ${m}`]) || 0;
      const a = Number(row[`Actual ${m}`]) || 0;
      periodBudget += b;
      periodActual += a;
      monthlyBudget[m] += b;
      monthlyActual[m] += a;
    }
    ytdBudget += periodBudget;
    ytdActual += periodActual;

    const categoryKey = getCategoryKey(row);
    const existingCat = categoryTotals.get(categoryKey) || {
      label: `${row['Category Name'] || 'Unassigned'} (${projectId} | ${normalizeCategoryId(row['Category Id'])})`,
      value: 0,
    };
    existingCat.value += annual;
    categoryTotals.set(categoryKey, existingCat);

    const line = String(row['Budget Line'] || 'Unassigned Budget Line').trim();
    const lineItem = budgetLineTotals.get(line) || { budget: 0, actual: 0 };
    lineItem.budget += annual;
    lineItem.actual += actualAnnual;
    budgetLineTotals.set(line, lineItem);
  }

  return {
    projectIds,
    ytdBudget,
    ytdActual,
    ytdVariance: ytdBudget - ytdActual,
    ytdUtilization: ytdBudget > 0 ? (ytdActual / ytdBudget) * 100 : 0,
    annualBudget,
    annualActual,
    annualVariance: annualBudget - annualActual,
    annualUtilization: annualBudget > 0 ? (annualActual / annualBudget) * 100 : 0,
    openPO,
    monthlyBudget,
    monthlyActual,
    categoryTotals,
    budgetLineTotals,
  };
}

export function getRiskCategory(utilizationPct: number, balance: number): string {
  if (utilizationPct > 100) return 'High Overspend Risk';
  if (utilizationPct > 85) return 'Medium Risk';
  if (utilizationPct < 50 && balance > 0) return 'Underutilization Risk';
  return 'Low Risk';
}

export function getRiskScore(utilizationPct: number, balance: number): number {
  const overspendWeight = utilizationPct > 100 ? (utilizationPct - 100) * 2 : 0;
  const underspendWeight = utilizationPct < 50 ? (50 - utilizationPct) * 1.5 : 0;
  const balanceWeight = Math.abs(balance) / 100000;
  return Math.round((overspendWeight + underspendWeight + balanceWeight) * 10) / 10;
}

export function getSuggestedAction(riskCategory: string): string {
  switch (riskCategory) {
    case 'High Overspend Risk':
      return 'Freeze non-essential expenses and reallocate funds immediately.';
    case 'Medium Risk':
      return 'Monitor spend closely against monthly forecasts.';
    case 'Underutilization Risk':
      return 'Accelerate planned project activities and clear pending commitments.';
    default:
      return 'Maintain current spending trajectory.';
  }
}

export function getQuarterName(dateObj: Date | null | undefined): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return 'Q1';
  const m = dateObj.getMonth();
  if (m >= 3 && m <= 5) return 'Q1';
  if (m >= 6 && m <= 8) return 'Q2';
  if (m >= 9 && m <= 11) return 'Q3';
  return 'Q4';
}

export function getUtilizationBadge(utilizationPct: number): {
  label: string;
  toneClass: string;
} {
  if (utilizationPct > 100) {
    return { label: 'Overspent', toneClass: 'mb-badge-red' };
  }
  if (utilizationPct >= 90) {
    return { label: 'On Track', toneClass: 'mb-badge-green' };
  }
  return { label: 'Underspend', toneClass: 'mb-badge-blue' };
}

export function rowMatchesGlobalSearch(row: Record<string, unknown>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const terms = q.split(/\s+/).filter(Boolean);
  const haystack = Object.entries(row)
    .map(([k, v]) => `${k} ${v ?? ''}`)
    .join(' ')
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}
