import type { ProcessedBudgetRow } from '../types/budget';
import {
  buildAssistantContext,
  type AssistantContextSnapshot,
  type DatasetSummaryTotals,
  type GroupSummaryItem,
  type LineRollupItem,
} from './assistantContext';
import { formatINR, formatPct1 } from './budgetEngine';

export interface LocalAssistantParams {
  question: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  allRows: ProcessedBudgetRow[];
  dashboardRows: ProcessedBudgetRow[];
  monthColumns: string[];
  dashboardActiveMonths: string[];
  showingAllProjects: boolean;
  activeLabel: string;
}

function escapeCell(val: string | number | undefined | null): string {
  return String(val ?? '—').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '—';
}

function formatGroupTable(title: string, labelHeader: string, items: GroupSummaryItem[]): string {
  if (!items.length) return '';
  const rows = items.slice(0, 12).map(
    (g) =>
      `| ${escapeCell(g.name)} | ${g.projectCount} | ${formatINR(g.annualBudget)} | ${formatINR(g.annualActual)} | ${formatINR(g.annualVariance)} | ${formatPct1(g.annualUtilizationPct)} | ${formatINR(g.openPO)} |`,
  );
  return [
    `### ${title}`,
    '',
    `| ${labelHeader} | Projects | Annual Budget | Annual Actual | Variance | Util % | Open PO |`,
    `|---|---:|---:|---:|---:|---:|---:|`,
    ...rows,
  ].join('\n');
}

function formatLineTable(title: string, lines: LineRollupItem[], limit = 10): string {
  if (!lines.length) return '';
  const rows = lines.slice(0, limit).map(
    (l) =>
      `| ${escapeCell(l.projectId)} | ${escapeCell(l.funder)} | ${escapeCell(l.budgetLine || l.categoryName)} | ${formatINR(l.annualBudget)} | ${formatINR(l.annualActual)} | ${formatINR(l.variance)} | ${formatPct1(l.utilizationPct)} |`,
  );
  return [
    `### ${title}`,
    '',
    `| Project Id | Funder | Budget Line | Annual Budget | Annual Actual | Variance | Util % |`,
    `|---|---|---|---:|---:|---:|---:|`,
    ...rows,
  ].join('\n');
}

function formatDatasetDiffNote(ctx: AssistantContextSnapshot): string {
  const full = ctx.fullDatasetSummary;
  const dash = ctx.dashboardFilteredSummary;
  if (!full || !dash) return '';
  if (full.rowCount === dash.rowCount && full.annualBudget === dash.annualBudget) {
    return `*Source: **${ctx.scope}** (${dash.rowCount.toLocaleString('en-IN')} line items, ${dash.projectCount} projects, period: ${ctx.dashboardPeriod}).*`;
  }
  return `*Showing **Filtered Dashboard View** (${dash.rowCount.toLocaleString('en-IN')} rows, ${dash.projectCount} projects, period: ${ctx.dashboardPeriod}) out of **Full Loaded Dataset** (${full.rowCount.toLocaleString('en-IN')} rows, ${full.projectCount} projects).*`;
}

function renderExecutiveSummary(ctx: AssistantContextSnapshot): string {
  const dash = ctx.dashboardFilteredSummary as DatasetSummaryTotals;
  const full = ctx.fullDatasetSummary as DatasetSummaryTotals;
  const committedActual = dash.annualActual + dash.openPO;
  const committedUtilPct = dash.annualBudget > 0 ? (committedActual / dash.annualBudget) * 100 : 0;

  const lines = [
    `Here is the executive financial overview for **${ctx.scope}** (${ctx.dashboardPeriod}):`,
    '',
    formatDatasetDiffNote(ctx),
    '',
    '| Metric | Filtered Dashboard View | Full Loaded Dataset |',
    '|---|---:|---:|',
    `| Active Projects | ${dash.projectCount} | ${full.projectCount} |`,
    `| YTD Budget | ${formatINR(dash.ytdBudget)} | ${formatINR(full.ytdBudget)} |`,
    `| YTD Actual Spend | ${formatINR(dash.ytdActual)} | ${formatINR(full.ytdActual)} |`,
    `| YTD Variance | ${formatINR(dash.ytdVariance)} | ${formatINR(full.ytdVariance)} |`,
    `| YTD Utilization % | ${formatPct1(dash.ytdUtilizationPct)} | ${formatPct1(full.ytdUtilizationPct)} |`,
    `| Annual Budget | ${formatINR(dash.annualBudget)} | ${formatINR(full.annualBudget)} |`,
    `| Annual Actual Spend | ${formatINR(dash.annualActual)} | ${formatINR(full.annualActual)} |`,
    `| Annual Variance | ${formatINR(dash.annualVariance)} | ${formatINR(full.annualVariance)} |`,
    `| Annual Utilization % | ${formatPct1(dash.annualUtilizationPct)} | ${formatPct1(full.annualUtilizationPct)} |`,
    `| Open PO Commitments | ${formatINR(dash.openPO)} | ${formatINR(full.openPO)} |`,
    '',
    '**Key Takeaways:**',
    `- **YTD Burn Health:** YTD spend stands at **${formatPct1(dash.ytdUtilizationPct)}** (${formatINR(dash.ytdActual)} of ${formatINR(dash.ytdBudget)}), leaving a YTD variance of **${formatINR(dash.ytdVariance)}**.`,
    `- **Annual Headroom & Commitments:** Against ${formatINR(dash.annualBudget)} approved annual allocation, actual expenditure is **${formatPct1(dash.annualUtilizationPct)}**. Factoring in **${formatINR(dash.openPO)}** of Open PO commitments brings effective committed utilization to **${formatPct1(committedUtilPct)}**.`,
  ];

  const topRegions = (ctx.byRegion || []).slice(0, 4);
  if (topRegions.length > 0) {
    lines.push(
      `- **Top Regions by Budget:** ${topRegions.map((r) => `${r.name} (${formatINR(r.annualBudget)}, ${formatPct1(r.annualUtilizationPct)} util)`).join('; ')}.`,
    );
  }

  return lines.join('\n');
}

function renderRegionAndRiskView(ctx: AssistantContextSnapshot): string {
  const regions = ctx.byRegion || [];
  const projects = ctx.projects || [];

  const scoredRisks = [...projects]
    .filter((p) => p.annualBudget > 0)
    .sort((a, b) => {
      const aHigh = a.riskCategory.includes('Critical') || a.riskCategory.includes('High') ? 1 : 0;
      const bHigh = b.riskCategory.includes('Critical') || b.riskCategory.includes('High') ? 1 : 0;
      if (aHigh !== bHigh) return bHigh - aHigh;
      return Math.abs(b.annualVariance) - Math.abs(a.annualVariance);
    })
    .slice(0, 8);

  const parts = [
    'Regional performance breakdown and highest-risk projects based on budget variance and utilization thresholds:',
    '',
    formatDatasetDiffNote(ctx),
    '',
    formatGroupTable('Regional Budget & Utilization Comparison', 'Region', regions),
  ];

  if (scoredRisks.length > 0) {
    parts.push(
      '',
      '### Top Projects Requiring Risk Attention',
      '',
      '| Project Id | Project Name | Region | Annual Budget | Annual Actual | Variance | Util % | Risk Status |',
      '|---|---|---|---:|---:|---:|---:|---|',
      ...scoredRisks.map(
        (p) =>
          `| ${escapeCell(p.projectId)} | ${escapeCell(p.projectName)} | ${escapeCell(p.region)} | ${formatINR(p.annualBudget)} | ${formatINR(p.annualActual)} | ${formatINR(p.annualVariance)} | ${formatPct1(p.annualUtilizationPct)} | ${escapeCell(p.riskCategory)} |`,
      ),
    );
  }

  return parts.filter(Boolean).join('\n');
}

function renderUnderspendOverspend(ctx: AssistantContextSnapshot): string {
  const under = ctx.topUnderspentLines || [];
  const over = ctx.topOverspentLines || [];
  const parts = [
    'Breakdown of budget line items with the largest unspent balances and overspend variances:',
    '',
    formatDatasetDiffNote(ctx),
  ];

  if (under.length > 0) {
    parts.push('', formatLineTable('Top 10 Underspent Budget Lines', under, 10));
  } else {
    parts.push('', '- No underspent line items found in the active selection.');
  }

  if (over.length > 0) {
    parts.push('', formatLineTable('Top 10 Overspent Budget Lines', over, 10));
  } else {
    parts.push('', '- **Zero overspent budget lines** detected in the active selection.');
  }

  return parts.join('\n');
}

function renderFunderEmailDraft(ctx: AssistantContextSnapshot, question: string): string {
  const dash = ctx.dashboardFilteredSummary as DatasetSummaryTotals;
  const matchedFunder = (ctx.byFunder || []).find((f) =>
    question.toLowerCase().includes(f.name.toLowerCase()),
  );
  const recipientName = matchedFunder ? matchedFunder.name : 'Funding Partner / Donor Team';
  const budget = matchedFunder ? matchedFunder.annualBudget : dash.annualBudget;
  const actual = matchedFunder ? matchedFunder.annualActual : dash.annualActual;
  const variance = matchedFunder ? matchedFunder.annualVariance : dash.annualVariance;
  const utilPct = matchedFunder ? matchedFunder.annualUtilizationPct : dash.annualUtilizationPct;
  const openPO = matchedFunder ? matchedFunder.openPO : dash.openPO;
  const committedTotal = actual + openPO;
  const committedPct = budget > 0 ? (committedTotal / budget) * 100 : 0;

  return [
    `Here is a ready-to-send variance & Open PO update email for **${escapeCell(recipientName)}**:`,
    '',
    `> **Subject:** Budget Utilization & Open PO Update — ${ctx.dashboardPeriod} | Magic Bus India Foundation`,
    '',
    `Dear ${escapeCell(recipientName)},`,
    '',
    `Please find below the financial utilization summary for the reporting period **${ctx.dashboardPeriod}** (${matchedFunder ? `${matchedFunder.projectCount} project(s)` : `${dash.projectCount} projects across ${ctx.scope}`}):`,
    '',
    '| Financial Metric | Amount / Share |',
    '|---|---:|',
    `| Approved Annual Budget | ${formatINR(budget)} |`,
    `| Actual Expenditure Incurred | ${formatINR(actual)} (${formatPct1(utilPct)}) |`,
    `| Open Purchase Orders (Committed) | ${formatINR(openPO)} |`,
    `| Total Committed Spend (Actual + Open PO) | ${formatINR(committedTotal)} (${formatPct1(committedPct)}) |`,
    `| Remaining Uncommitted Balance | ${formatINR(Math.max(0, budget - committedTotal))} |`,
    `| Unspent Variance (Budget − Actual) | ${formatINR(variance)} |`,
    '',
    '**Variance & Commitment Explanation:**',
    `- While booked expenditure stands at **${formatPct1(utilPct)}**, an additional **${formatINR(openPO)}** is already contracted under active Open Purchase Orders awaiting vendor invoicing and delivery completion.`,
    '- Including these committed Open POs raises overall execution progress to **' + formatPct1(committedPct) + '**, with remaining activities scheduled over the upcoming program months.',
    '',
    'Please let us know if you would like a project-wise or budget-line breakdown ahead of the next review.',
    '',
    'Warm regards,  ',
    '**Finance & Program Monitoring Team**  ',
    'Magic Bus India Foundation',
  ].join('\n');
}

function renderBurnRateForecast(ctx: AssistantContextSnapshot): string {
  const dash = ctx.dashboardFilteredSummary as DatasetSummaryTotals;
  const timeline = ctx.monthlyTimeline || [];

  if (!timeline.length) {
    return 'No monthly budget/actual columns are available in the loaded workbooks to compute a monthly burn rate trend.';
  }

  const activeSpendMonths = timeline.filter((m) => m.actual > 0 || m.budget > 0);
  const completedActualMonths = timeline.filter((m) => m.actual > 0);
  const totalMonthlyActual = timeline.reduce((s, m) => s + m.actual, 0);
  const avgMonthlyBurn =
    completedActualMonths.length > 0 ? totalMonthlyActual / completedActualMonths.length : 0;
  const remainingAnnualBalance = Math.max(0, dash.annualBudget - dash.annualActual);
  const remainingAfterPO = Math.max(0, remainingAnnualBalance - dash.openPO);
  const monthsRemaining = Math.max(1, 12 - completedActualMonths.length);
  const requiredMonthlyRunRate = remainingAnnualBalance / monthsRemaining;
  const peakMonth = [...timeline].sort((a, b) => b.actual - a.actual)[0];

  const rows = timeline.map((m) => {
    const u = m.budget > 0 ? (m.actual / m.budget) * 100 : 0;
    return `| ${escapeCell(m.month)} | ${formatINR(m.budget)} | ${formatINR(m.actual)} | ${formatINR(m.variance)} | ${formatPct1(u)} |`;
  });

  return [
    'Monthly spending trend and required burn rate forecast across the loaded Indian Financial Year months:',
    '',
    formatDatasetDiffNote(ctx),
    '',
    '| Forecast Indicator | Value |',
    '|---|---:|',
    `| Active Reporting Months | ${activeSpendMonths.length} month(s) (${completedActualMonths.length} with booked actuals) |`,
    `| Average Monthly Actual Burn | ${formatINR(avgMonthlyBurn)} / month |`,
    `| Peak Monthly Spend | ${peakMonth ? `${peakMonth.month} (${formatINR(peakMonth.actual)})` : '—'} |`,
    `| Remaining Annual Budget Balance | ${formatINR(remainingAnnualBalance)} |`,
    `| Balance After Open PO Commitments | ${formatINR(remainingAfterPO)} |`,
    `| Required Run Rate (~${monthsRemaining} mo left in 12-mo FY) | ${formatINR(requiredMonthlyRunRate)} / month |`,
    '',
    '### Month-by-Month Budget vs Actual Trend',
    '',
    '| Month | Monthly Budget | Monthly Actual | Variance | Util % |',
    '|---|---:|---:|---:|---:|',
    ...rows,
  ].join('\n');
}

function renderCsrComplianceAnswer(ctx: AssistantContextSnapshot): string {
  const lines = [
    '### India CSR Compliance Rules — Section 135 (Companies Act, 2013)',
    '',
    'Key statutory rules governing CSR spending and **unspent funds** for corporate donors and implementing partners (NGOs):',
    '',
    '| Provision / Rule | Key Requirement | Timeline |',
    '|---|---|---|',
    '| **Section 135(5)** | Companies meeting net worth (₹500 Cr+), turnover (₹1,000 Cr+), or net profit (₹5 Cr+) thresholds must spend at least **2% of average net profits** of the preceding 3 FYs. | Every Financial Year |',
    '| **Unspent Ongoing Project Funds — Sec 135(6)** | Unspent CSR amounts earmarked for an **Ongoing Project** must be transferred by the company to a special **Unspent CSR Account** within the bank. | Within **30 days** of FY close (by 30 April) |',
    '| **3-Year Execution Window** | Funds in the Unspent CSR Account must be utilized toward that ongoing project within **3 succeeding financial years**, failing which the remaining amount transfers to a **Schedule VII Fund**. | Within **30 days** after year 3 closes |',
    '| **Other Unspent Funds (Non-Ongoing)** | Any unspent CSR amount NOT linked to an ongoing project must be transferred directly to a **Schedule VII Fund** (e.g., PM National Relief Fund, Clean Ganga Fund). | Within **6 months** of FY close (by 30 September) |',
    '| **CSR-1 & Utilization Tracking** | Implementing NGOs must hold active **Form CSR-1 registration** with MCA and issue **Fund Utilization Certificates (UCs)** aligned with approved project milestones. | Annual / Grant Closure |',
  ];

  if (ctx.datasetLoaded && ctx.dashboardFilteredSummary) {
    const dash = ctx.dashboardFilteredSummary;
    lines.push(
      '',
      '**Relevance to Loaded Magic Bus Portfolio:**',
      `- Current unspent annual variance is **${formatINR(dash.annualVariance)}** (with **${formatINR(dash.openPO)}** tied to Open POs). Reviewing projects under **< 50% utilization** early helps partners avoid year-end CSR-2 transfer bottlenecks before **30 April**.`,
    );
  }

  return lines.join('\n');
}

function renderOpenPoAnalysis(ctx: AssistantContextSnapshot): string {
  const dash = ctx.dashboardFilteredSummary as DatasetSummaryTotals;
  const topPoProjects = [...(ctx.projects || [])]
    .filter((p) => p.openPO > 0)
    .sort((a, b) => b.openPO - a.openPO)
    .slice(0, 10);

  const committed = dash.annualActual + dash.openPO;
  const committedPct = dash.annualBudget > 0 ? (committed / dash.annualBudget) * 100 : 0;

  const parts = [
    `Total **Open PO commitments** in the active view equal **${formatINR(dash.openPO)}**. Including booked expenditure (${formatINR(dash.annualActual)}), total committed utilization is **${formatPct1(committedPct)}** of the ${formatINR(dash.annualBudget)} annual budget.`,
    '',
    formatDatasetDiffNote(ctx),
  ];

  if (topPoProjects.length > 0) {
    parts.push(
      '',
      '### Top Projects by Open PO Commitments',
      '',
      '| Project Id | Project Name | Region | Annual Budget | Annual Actual | Open PO | Effective Util % |',
      '|---|---|---|---:|---:|---:|---:|',
      ...topPoProjects.map((p) => {
        const eff = p.annualBudget > 0 ? ((p.annualActual + p.openPO) / p.annualBudget) * 100 : 0;
        return `| ${escapeCell(p.projectId)} | ${escapeCell(p.projectName)} | ${escapeCell(p.region)} | ${formatINR(p.annualBudget)} | ${formatINR(p.annualActual)} | ${formatINR(p.openPO)} | ${formatPct1(eff)} |`;
      }),
    );
  } else {
    parts.push('', '- No projects with non-zero Open PO balances were found.');
  }

  return parts.join('\n');
}

function renderProjectLookup(ctx: AssistantContextSnapshot, projectIdToken: string): string | null {
  const project = (ctx.projects || []).find(
    (p) => p.projectId.toLowerCase() === projectIdToken.toLowerCase(),
  );
  const matchedLines = (ctx.queryMatchedLines || []).filter(
    (l) => l.projectId.toLowerCase() === projectIdToken.toLowerCase(),
  );

  if (!project && !matchedLines.length) return null;

  const parts: string[] = [];
  if (project) {
    parts.push(
      `### Project Details: ${escapeCell(project.projectId)} — ${escapeCell(project.projectName)}`,
      '',
      `| Attribute | Value |`,
      `|---|---|`,
      `| Region / Program Type | ${escapeCell(project.region)} · ${escapeCell(project.programType)} |`,
      `| Funder | ${escapeCell(project.funder)} |`,
      `| Projected Timeline | ${escapeCell(project.startDate)} → ${escapeCell(project.endDate)} |`,
      `| Risk Status | **${escapeCell(project.riskCategory)}** |`,
      `| YTD Budget / Actual | ${formatINR(project.ytdBudget)} / ${formatINR(project.ytdActual)} |`,
      `| Annual Budget / Actual | ${formatINR(project.annualBudget)} / ${formatINR(project.annualActual)} (${formatPct1(project.annualUtilizationPct)}) |`,
      `| Annual Variance / Open PO | ${formatINR(project.annualVariance)} / ${formatINR(project.openPO)} |`,
    );
  }

  if (matchedLines.length > 0) {
    parts.push('', formatLineTable(`Line Items for ${projectIdToken.toUpperCase()}`, matchedLines, 15));
  }

  return parts.join('\n');
}

function renderExcelAndDashboardHelp(): string {
  return [
    '### Excel Formula & Dashboard Analysis Guide',
    '',
    '| Use Case | Formula / Dashboard Feature |',
    '|---|---|',
    '| **Variance Formula** | `=Annual_Budget - Annual_Actual` (Positive = Underspent headroom, Negative = Overspent) |',
    '| **Utilization %** | `=IF(Budget=0, 0, Actual / Budget)` formatted as `0.0%` |',
    '| **Committed Spend %** | `=IF(Budget=0, 0, (Actual + Open_PO) / Budget)` |',
    '| **YTD Sum by Project & Category** | `=SUMIFS(ActualRange, ProjectIdRange, A2, CategoryIdRange, B2)` |',
    '| **Dashboard Smart Filters** | Click **Smart Filters** on Main Dashboard to slice KPIs & charts without altering other Report tabs. |',
    '| **Exports** | Every report supports **Excel**, **CSV**, **PDF**, **Print**, and **Email** summary exports. |',
  ].join('\n');
}

export function generateLocalAssistantReply(params: LocalAssistantParams): string {
  const { question, history = [] } = params;
  const ctx = buildAssistantContext(params);
  const q = question.toLowerCase().trim();

  // Combine previous user question context if current prompt is a brief follow-up
  const lastUserTurn = [...history].reverse().find((h) => h.role === 'user')?.text || '';
  const projectIdMatch =
    q.match(/\bpr\d{3,6}\b/i) ||
    ((q.includes('this project') || q.includes('more details')) &&
      lastUserTurn.match(/\bpr\d{3,6}\b/i));

  // General non-dataset answers that still work even before Excel files finish loading
  if (
    q.includes('csr') ||
    q.includes('section 135') ||
    q.includes('compliance') ||
    q.includes('schedule vii')
  ) {
    return renderCsrComplianceAnswer(ctx);
  }

  if (
    q.includes('excel') ||
    q.includes('formula') ||
    q.includes('vlookup') ||
    q.includes('xlookup') ||
    q.includes('sumifs')
  ) {
    return renderExcelAndDashboardHelp();
  }

  if (!ctx.datasetLoaded || !ctx.fullDatasetSummary) {
    if (q.includes('email') || q.includes('draft')) {
      return renderFunderEmailDraft(
        {
          ...ctx,
          datasetLoaded: true,
          dashboardPeriod: 'Current Reporting Period',
          dashboardFilteredSummary: {
            rowCount: 0,
            projectCount: 0,
            ytdBudget: 0,
            ytdActual: 0,
            ytdVariance: 0,
            ytdUtilizationPct: 0,
            annualBudget: 0,
            annualActual: 0,
            annualVariance: 0,
            annualUtilizationPct: 0,
            openPO: 0,
          },
          byFunder: [],
        },
        question,
      );
    }
    return [
      'No Excel workbook data is loaded in the dashboard yet. Once Google Drive finishes auto-syncing (or after clicking **Refresh Data**), I can immediately summarize budgets, projects, funders, regions, burn rates, and line items.',
      '',
      'Even without a loaded dataset, you can ask me about **India CSR Section 135 rules**, **Excel financial formulas**, or **drafting funder update email templates**.',
    ].join('\n');
  }

  if (projectIdMatch) {
    const exactReport = renderProjectLookup(ctx, projectIdMatch[0]);
    if (exactReport) return exactReport;
  }

  if (q.includes('email') || q.includes('draft') || q.includes('letter') || q.includes('mail')) {
    return renderFunderEmailDraft(ctx, question);
  }

  if (q.includes('burn rate') || q.includes('monthly') || q.includes('trend') || q.includes('forecast')) {
    return renderBurnRateForecast(ctx);
  }

  if (q.includes('underspend') || q.includes('underspent') || q.includes('overspend') || q.includes('overspent')) {
    return renderUnderspendOverspend(ctx);
  }

  if (q.includes('region') || q.includes('risk')) {
    return renderRegionAndRiskView(ctx);
  }

  if (q.includes('open po') || /\bpo\b/.test(q) || q.includes('commitment')) {
    return renderOpenPoAnalysis(ctx);
  }

  if (q.includes('funder') || q.includes('donor')) {
    return [
      'Funder-wise budget allocation, actual spend, and Open PO overview:',
      '',
      formatDatasetDiffNote(ctx),
      '',
      formatGroupTable('Top Funders by Annual Budget', 'Funder Name', ctx.byFunder || []),
    ].join('\n');
  }

  if (q.includes('broad category') || q.includes('category')) {
    return [
      'Broad Category budget allocation and spending summary:',
      '',
      formatDatasetDiffNote(ctx),
      '',
      formatGroupTable('Spend by Broad Category', 'Broad Category', ctx.byBroadCategory || []),
    ].join('\n');
  }

  if (q.includes('sof') || q.includes('source of fund')) {
    return [
      'Source of Fund (SOF) summary:',
      '',
      formatDatasetDiffNote(ctx),
      '',
      formatGroupTable('Budget by Source of Fund (SOF)', 'SOF', ctx.bySof || []),
    ].join('\n');
  }

  if (q.includes('program')) {
    return [
      'Program Type performance summary:',
      '',
      formatDatasetDiffNote(ctx),
      '',
      formatGroupTable('Budget by Program Type', 'Program Type', ctx.byProgramType || []),
    ].join('\n');
  }

  if (
    q.includes('executive') ||
    q.includes('summary') ||
    q.includes('overview') ||
    q.includes('total') ||
    q.includes('kpi') ||
    q.includes('utilization') ||
    q.includes('utilisation')
  ) {
    return renderExecutiveSummary(ctx);
  }

  // Dynamic keyword search across all rows (e.g., "Salary", "Zendesk", "Kolkata", "Livelihood")
  const matched = ctx.queryMatchedLines || [];
  if (matched.length > 0) {
    const mBudget = matched.reduce((s, r) => s + r.annualBudget, 0);
    const mActual = matched.reduce((s, r) => s + r.annualActual, 0);
    const mPO = matched.reduce((s, r) => s + r.openPO, 0);
    const mUtil = mBudget > 0 ? (mActual / mBudget) * 100 : 0;

    return [
      `Found **${matched.length}** matching budget line(s) across the loaded dataset (showing top matches):`,
      '',
      `- **Matched Totals:** Annual Budget **${formatINR(mBudget)}** · Annual Actual **${formatINR(mActual)}** (${formatPct1(mUtil)}) · Variance **${formatINR(mBudget - mActual)}** · Open PO **${formatINR(mPO)}**`,
      '',
      formatLineTable('Matching Budget Lines', matched, 12),
    ].join('\n');
  }

  // Fallback with live portfolio snapshot + suggested queries
  return [
    renderExecutiveSummary(ctx),
    '',
    '---',
    '**Try asking specifically:**',
    '- *"Compare regions and top 5 highest-risk projects"*',
    '- *"Show details for project PR2935"* or any funder/category name (e.g. *"Salary"*, *"Zendesk"*)',
    '- *"Analyze monthly burn rate and remaining run rate"* or *"Draft funder email"*',
  ].join('\n');
}
