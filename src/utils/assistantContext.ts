import type { ProcessedBudgetRow } from '../types/budget';
import {
  formatMonthYear,
  getRiskCategory,
  normalizeCategoryId,
  parseDDMMYY,
} from './budgetEngine';

export interface BuildContextParams {
  allRows: ProcessedBudgetRow[];
  dashboardRows: ProcessedBudgetRow[];
  monthColumns: string[];
  dashboardActiveMonths: string[];
  showingAllProjects: boolean;
  activeLabel: string;
  question: string;
}

export interface DatasetSummaryTotals {
  rowCount: number;
  projectCount: number;
  ytdBudget: number;
  ytdActual: number;
  ytdVariance: number;
  ytdUtilizationPct: number;
  annualBudget: number;
  annualActual: number;
  annualVariance: number;
  annualUtilizationPct: number;
  openPO: number;
}

export interface GroupSummaryItem {
  name: string;
  projectCount: number;
  annualBudget: number;
  annualActual: number;
  annualVariance: number;
  annualUtilizationPct: number;
  ytdBudget: number;
  ytdActual: number;
  openPO: number;
}

export interface ProjectSummaryItem {
  projectId: string;
  projectName: string;
  region: string;
  funder: string;
  programType: string;
  startDate: string;
  endDate: string;
  annualBudget: number;
  annualActual: number;
  annualVariance: number;
  annualUtilizationPct: number;
  ytdBudget: number;
  ytdActual: number;
  openPO: number;
  riskCategory: string;
}

export interface LineRollupItem {
  projectId: string;
  projectName: string;
  region: string;
  funder: string;
  broadCategory: string;
  categoryId: string;
  categoryName: string;
  sof: string;
  budgetLine: string;
  remarks?: string;
  annualBudget: number;
  annualActual: number;
  variance: number;
  utilizationPct: number;
  ytdBudget: number;
  ytdActual: number;
  openPO: number;
}

export interface MonthlyTimelineItem {
  month: string;
  budget: number;
  actual: number;
  variance: number;
}

export interface AssistantContextSnapshot {
  datasetLoaded: boolean;
  rowCount?: number;
  activeModule: string;
  scope: string;
  dashboardPeriod?: string;
  fullDatasetSummary?: DatasetSummaryTotals;
  dashboardFilteredSummary?: DatasetSummaryTotals;
  byRegion?: GroupSummaryItem[];
  byFunder?: GroupSummaryItem[];
  byProgramType?: GroupSummaryItem[];
  byBroadCategory?: GroupSummaryItem[];
  bySof?: GroupSummaryItem[];
  monthlyTimeline?: MonthlyTimelineItem[];
  projects?: ProjectSummaryItem[];
  topUnderspentLines?: LineRollupItem[];
  topOverspentLines?: LineRollupItem[];
  queryMatchedLines?: LineRollupItem[];
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'what',
  'which',
  'where',
  'when',
  'how',
  'much',
  'many',
  'show',
  'tell',
  'about',
  'total',
  'budget',
  'actual',
  'spend',
  'variance',
  'utilization',
  'utilisation',
  'project',
  'projects',
  'give',
  'list',
  'all',
  'are',
  'can',
  'you',
  'please',
  'explain',
  'compare',
  'between',
  'have',
  'has',
]);

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function summarizeTotals(rows: ProcessedBudgetRow[]): DatasetSummaryTotals {
  const projectSet = new Set<string>();
  let ytdBudget = 0;
  let ytdActual = 0;
  let annualBudget = 0;
  let annualActual = 0;
  let openPO = 0;

  for (const r of rows) {
    const pKey = String(r['Project Id'] || r['Project Name'] || '').trim();
    if (pKey) projectSet.add(pKey);
    ytdBudget += Number(r.YTDBudgetCalc) || 0;
    ytdActual += Number(r.YTDActualCalc) || 0;
    annualBudget += Number(r.AnnualBudgetCalc) || 0;
    annualActual += Number(r.ActualTotalCalc) || 0;
    openPO += Number(r.OpenPOVal) || 0;
  }

  return {
    rowCount: rows.length,
    projectCount: projectSet.size,
    ytdBudget: round2(ytdBudget),
    ytdActual: round2(ytdActual),
    ytdVariance: round2(ytdBudget - ytdActual),
    ytdUtilizationPct: ytdBudget > 0 ? round2((ytdActual / ytdBudget) * 100) : 0,
    annualBudget: round2(annualBudget),
    annualActual: round2(annualActual),
    annualVariance: round2(annualBudget - annualActual),
    annualUtilizationPct: annualBudget > 0 ? round2((annualActual / annualBudget) * 100) : 0,
    openPO: round2(openPO),
  };
}

function groupSummary(
  rows: ProcessedBudgetRow[],
  keyFn: (r: ProcessedBudgetRow) => string,
  limit = 25,
): GroupSummaryItem[] {
  const map = new Map<
    string,
    {
      name: string;
      projects: Set<string>;
      annualBudget: number;
      annualActual: number;
      ytdBudget: number;
      ytdActual: number;
      openPO: number;
    }
  >();

  for (const r of rows) {
    const label = keyFn(r) || 'Unspecified';
    const entry = map.get(label) || {
      name: label,
      projects: new Set<string>(),
      annualBudget: 0,
      annualActual: 0,
      ytdBudget: 0,
      ytdActual: 0,
      openPO: 0,
    };
    const pId = String(r['Project Id'] || r['Project Name'] || '').trim();
    if (pId) entry.projects.add(pId);
    entry.annualBudget += Number(r.AnnualBudgetCalc) || 0;
    entry.annualActual += Number(r.ActualTotalCalc) || 0;
    entry.ytdBudget += Number(r.YTDBudgetCalc) || 0;
    entry.ytdActual += Number(r.YTDActualCalc) || 0;
    entry.openPO += Number(r.OpenPOVal) || 0;
    map.set(label, entry);
  }

  return Array.from(map.values())
    .map((e) => ({
      name: e.name,
      projectCount: e.projects.size,
      annualBudget: round2(e.annualBudget),
      annualActual: round2(e.annualActual),
      annualVariance: round2(e.annualBudget - e.annualActual),
      annualUtilizationPct:
        e.annualBudget > 0 ? round2((e.annualActual / e.annualBudget) * 100) : 0,
      ytdBudget: round2(e.ytdBudget),
      ytdActual: round2(e.ytdActual),
      openPO: round2(e.openPO),
    }))
    .sort((a, b) => b.annualBudget - a.annualBudget)
    .slice(0, limit);
}

export function buildAssistantContext({
  allRows,
  dashboardRows,
  monthColumns,
  dashboardActiveMonths,
  showingAllProjects,
  activeLabel,
  question,
}: BuildContextParams): AssistantContextSnapshot {
  if (!allRows.length) {
    return {
      datasetLoaded: false,
      rowCount: 0,
      activeModule: activeLabel,
      scope: showingAllProjects ? 'All Projects' : 'Listed Active Projects',
    };
  }

  // Prefer dashboardRows when filtered down, while keeping full loaded dataset totals & projects too
  const focusRows = dashboardRows.length > 0 ? dashboardRows : allRows;
  const focusMonths = dashboardActiveMonths.length > 0 ? dashboardActiveMonths : monthColumns;

  const projectMap = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      region: string;
      funder: string;
      programType: string;
      startDate: string;
      endDate: string;
      annualBudget: number;
      annualActual: number;
      ytdBudget: number;
      ytdActual: number;
      openPO: number;
    }
  >();

  for (const r of allRows) {
    const id = String(r['Project Id'] ?? '').trim();
    const name = String(r['Project Name'] ?? '').trim();
    const key = id || name;
    if (!key) continue;

    const existing = projectMap.get(key) || {
      projectId: id,
      projectName: name,
      region: String(r.Region ?? '').trim(),
      funder: String(r['Funder Name'] ?? '').trim(),
      programType: String(r['Program Type'] ?? '').trim(),
      startDate: String(r['Projected Start Date'] ?? '').trim(),
      endDate: String(r['Projected End Date'] ?? '').trim(),
      annualBudget: 0,
      annualActual: 0,
      ytdBudget: 0,
      ytdActual: 0,
      openPO: 0,
    };
    if (!existing.projectName && name) existing.projectName = name;
    existing.annualBudget += Number(r.AnnualBudgetCalc) || 0;
    existing.annualActual += Number(r.ActualTotalCalc) || 0;
    existing.ytdBudget += Number(r.YTDBudgetCalc) || 0;
    existing.ytdActual += Number(r.YTDActualCalc) || 0;
    existing.openPO += Number(r.OpenPOVal) || 0;
    projectMap.set(key, existing);
  }

  const projectsSummary: ProjectSummaryItem[] = Array.from(projectMap.values())
    .map((p) => {
      const variance = p.annualBudget - p.annualActual;
      const utilPct = p.annualBudget > 0 ? (p.annualActual / p.annualBudget) * 100 : 0;
      return {
        projectId: p.projectId,
        projectName: p.projectName,
        region: p.region,
        funder: p.funder,
        programType: p.programType,
        startDate: p.startDate,
        endDate: p.endDate,
        annualBudget: round2(p.annualBudget),
        annualActual: round2(p.annualActual),
        annualVariance: round2(variance),
        annualUtilizationPct: round2(utilPct),
        ytdBudget: round2(p.ytdBudget),
        ytdActual: round2(p.ytdActual),
        openPO: round2(p.openPO),
        riskCategory: getRiskCategory(utilPct, variance),
      };
    })
    .sort((a, b) => b.annualBudget - a.annualBudget)
    .slice(0, 120);

  const lineRollup: LineRollupItem[] = focusRows.map((r) => {
    const budget = Number(r.AnnualBudgetCalc) || 0;
    const actual = Number(r.ActualTotalCalc) || 0;
    const variance = budget - actual;
    return {
      projectId: String(r['Project Id'] ?? '').trim(),
      projectName: String(r['Project Name'] ?? '').trim(),
      region: String(r.Region ?? '').trim(),
      funder: String(r['Funder Name'] ?? '').trim(),
      broadCategory: String(r['Broad Category'] ?? '').trim(),
      categoryId: normalizeCategoryId(r['Category Id']),
      categoryName: String(r['Category Name'] ?? '').trim(),
      sof: String(r.SOF ?? '').trim(),
      budgetLine: String(r['Budget Line'] ?? '').trim(),
      annualBudget: round2(budget),
      annualActual: round2(actual),
      variance: round2(variance),
      utilizationPct: budget > 0 ? round2((actual / budget) * 100) : 0,
      ytdBudget: round2(Number(r.YTDBudgetCalc) || 0),
      ytdActual: round2(Number(r.YTDActualCalc) || 0),
      openPO: round2(Number(r.OpenPOVal) || 0),
    };
  });

  const topUnderspentLines = [...lineRollup]
    .filter((l) => l.variance > 0)
    .sort((a, b) => b.variance - a.variance)
    .slice(0, 15);

  const topOverspentLines = [...lineRollup]
    .filter((l) => l.variance < 0)
    .sort((a, b) => a.variance - b.variance)
    .slice(0, 15);

  // Dynamic keyword matching across ALL loaded rows so user can query any project/line/SOF/category
  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const queryMatchedLines: LineRollupItem[] =
    tokens.length > 0
      ? allRows
          .map((r) => {
            const haystack = [
              r['Project Id'],
              r['Project Name'],
              r['Funder Name'],
              r.Region,
              r['Program Type'],
              r['Broad Category'],
              r['Category Id'],
              r['Category Name'],
              r.SOF,
              r['Budget Line'],
              r.Remarks,
            ]
              .map((v) => String(v ?? '').toLowerCase())
              .join(' ');
            const score = tokens.reduce((s, tok) => s + (haystack.includes(tok) ? 1 : 0), 0);
            return { row: r, score };
          })
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 40)
          .map(({ row: r }) => {
            const budget = Number(r.AnnualBudgetCalc) || 0;
            const actual = Number(r.ActualTotalCalc) || 0;
            return {
              projectId: String(r['Project Id'] ?? '').trim(),
              projectName: String(r['Project Name'] ?? '').trim(),
              region: String(r.Region ?? '').trim(),
              funder: String(r['Funder Name'] ?? '').trim(),
              broadCategory: String(r['Broad Category'] ?? '').trim(),
              categoryId: normalizeCategoryId(r['Category Id']),
              categoryName: String(r['Category Name'] ?? '').trim(),
              sof: String(r.SOF ?? '').trim(),
              budgetLine: String(r['Budget Line'] ?? '').trim(),
              remarks: String(r.Remarks ?? '').trim(),
              annualBudget: round2(budget),
              annualActual: round2(actual),
              variance: round2(budget - actual),
              utilizationPct: budget > 0 ? round2((actual / budget) * 100) : 0,
              ytdBudget: round2(Number(r.YTDBudgetCalc) || 0),
              ytdActual: round2(Number(r.YTDActualCalc) || 0),
              openPO: round2(Number(r.OpenPOVal) || 0),
            };
          })
      : [];

  const monthlyTimeline: MonthlyTimelineItem[] = focusMonths.map((m) => {
    let budget = 0;
    let actual = 0;
    for (const r of focusRows) {
      budget += Number(r[`Budget ${m}`]) || 0;
      actual += Number(r[`Actual ${m}`]) || 0;
    }
    return {
      month: formatMonthYear(parseDDMMYY(m)) || m,
      budget: round2(budget),
      actual: round2(actual),
      variance: round2(budget - actual),
    };
  });

  return {
    datasetLoaded: true,
    activeModule: activeLabel,
    scope: showingAllProjects ? 'All Projects' : 'Listed Active Projects',
    dashboardPeriod:
      focusMonths.length > 0
        ? `${formatMonthYear(parseDDMMYY(focusMonths[0])) || focusMonths[0]} to ${
            formatMonthYear(parseDDMMYY(focusMonths[focusMonths.length - 1])) ||
            focusMonths[focusMonths.length - 1]
          }`
        : 'All Available Months',
    fullDatasetSummary: summarizeTotals(allRows),
    dashboardFilteredSummary: summarizeTotals(focusRows),
    byRegion: groupSummary(focusRows, (r) => String(r.Region ?? '').trim(), 20),
    byFunder: groupSummary(focusRows, (r) => String(r['Funder Name'] ?? '').trim(), 25),
    byProgramType: groupSummary(focusRows, (r) => String(r['Program Type'] ?? '').trim(), 20),
    byBroadCategory: groupSummary(focusRows, (r) => String(r['Broad Category'] ?? '').trim(), 20),
    bySof: groupSummary(focusRows, (r) => String(r.SOF ?? '').trim(), 20),
    monthlyTimeline,
    projects: projectsSummary,
    topUnderspentLines,
    topOverspentLines,
    queryMatchedLines,
  };
}
