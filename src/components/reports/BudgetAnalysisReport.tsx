import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import type { BudgetDateMeta, BudgetRow, FunderProjectMeta } from '../../types/budget';
import {
  formatINR,
  formatPct2,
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

interface BudgetAnalysisReportProps {
  dataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
  onEmailExport: (payload: EmailPayload) => void;
  heading?: string;
}

export const BudgetAnalysisReport: React.FC<BudgetAnalysisReportProps> = ({
  dataset,
  monthColumns,
  budgetProjectDateMapping,
  funderProjectMapping,
  onEmailExport,
  heading = 'Budget Analysis & Line-Item Breakdown',
}) => {
  const {
    filterState,
    setFilterState,
    resetFilters,
    searchQuery,
    setSearchQuery,
    processedRows,
  } = useReportFilters(dataset, monthColumns, budgetProjectDateMapping, funderProjectMapping);

  const [projectPage, setProjectPage] = useState(1);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [allExpanded, setAllExpanded] = useState(false);

  const searchedRows = useMemo(() => {
    if (!searchQuery.trim()) return processedRows;
    return processedRows.filter((r) => rowMatchesGlobalSearch(r, searchQuery));
  }, [processedRows, searchQuery]);

  const projectIds = useMemo(
    () =>
      Array.from(
        new Set(searchedRows.map((r) => String(r['Project Id'] || '').trim()).filter(Boolean)),
      ),
    [searchedRows],
  );

  useEffect(() => {
    if (projectPage > projectIds.length) setProjectPage(1);
    setExpandedGroups(new Set());
    setAllExpanded(false);
  }, [projectIds.length, projectPage]);

  const currentProjectId = projectIds[projectPage - 1] || '';

  const projectRows = useMemo(
    () =>
      currentProjectId
        ? searchedRows.filter((r) => String(r['Project Id'] || '').trim() === currentProjectId)
        : [],
    [searchedRows, currentProjectId],
  );

  const currentProjectName = useMemo(
    () =>
      projectRows[0]?.['Project Name'] ||
      funderProjectMapping.get(currentProjectId)?.name ||
      'All Projects',
    [projectRows, currentProjectId, funderProjectMapping],
  );

  const groupedByBroadCategory = useMemo(() => {
    const map = new Map<string, typeof projectRows>();
    const sorted = [...projectRows].sort((a, b) => {
      const bc = String(a['Broad Category'] || '').localeCompare(String(b['Broad Category'] || ''));
      if (bc !== 0) return bc;
      return String(a['Category Id'] || '').localeCompare(String(b['Category Id'] || ''));
    });
    sorted.forEach((r) => {
      const g = String(r['Broad Category'] || 'Unassigned Category').trim() || 'Unassigned Category';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(r);
    });
    return Array.from(map.entries()).map(([group, rows]) => {
      const ytdB = rows.reduce((s, r) => s + r.YTDBudgetCalc, 0);
      const ytdA = rows.reduce((s, r) => s + r.YTDActualCalc, 0);
      const ytdV = ytdB - ytdA;
      const annB = rows.reduce((s, r) => s + r.AnnualBudgetCalc, 0);
      const annA = rows.reduce((s, r) => s + r.ActualTotalCalc, 0);
      const annV = annB - annA;
      const annU = annB > 0 ? (annA / annB) * 100 : 0;
      const openPO = rows.reduce((s, r) => s + r.OpenPOVal, 0);
      return { group, rows, ytdB, ytdA, ytdV, annB, annA, annV, annU, openPO };
    });
  }, [projectRows]);

  const totals = useMemo(() => {
    const ytdB = projectRows.reduce((s, r) => s + r.YTDBudgetCalc, 0);
    const ytdA = projectRows.reduce((s, r) => s + r.YTDActualCalc, 0);
    const ytdV = ytdB - ytdA;
    const annB = projectRows.reduce((s, r) => s + r.AnnualBudgetCalc, 0);
    const annA = projectRows.reduce((s, r) => s + r.ActualTotalCalc, 0);
    const annV = annB - annA;
    const annU = annB > 0 ? (annA / annB) * 100 : 0;
    const openPO = projectRows.reduce((s, r) => s + r.OpenPOVal, 0);
    return { ytdB, ytdA, ytdV, annB, annA, annV, annU, openPO };
  }, [projectRows]);

  const toggleGroup = (g: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  };

  const toggleAllGroups = () => {
    if (allExpanded) {
      setExpandedGroups(new Set());
      setAllExpanded(false);
    } else {
      setExpandedGroups(new Set(groupedByBroadCategory.map((g) => g.group)));
      setAllExpanded(true);
    }
  };

  // Excel & CSV retain all columns including Category Name, SOF, YTD, Annual, and 2-decimal Utilization %
  const fullHeaders = [
    'Region',
    'Funder ID',
    'Project Id',
    'Project Name',
    'Broad Category',
    'Category Id',
    'Category Name',
    'SOF',
    'Budget Line',
    'YTD Budget',
    'YTD Actual',
    'YTD Budget Variance',
    'Annual Budget',
    'Annual Actual',
    'Annual Variance',
    'Annual Utilization %',
    'Total Open PO Value',
  ];

  const mapRowFull = (r: (typeof projectRows)[number]) => ({
    Region: r.Region,
    'Funder ID': r['Funder ID'],
    'Project Id': r['Project Id'],
    'Project Name': r['Project Name'],
    'Broad Category': r['Broad Category'],
    'Category Id': normalizeCategoryId(r['Category Id']),
    'Category Name': r['Category Name'] || '',
    SOF: r.SOF || '',
    'Budget Line': r['Budget Line'],
    'YTD Budget': r.YTDBudgetCalc,
    'YTD Actual': r.YTDActualCalc,
    'YTD Budget Variance': r.YTDVariance,
    'Annual Budget': r.AnnualBudgetCalc,
    'Annual Actual': r.ActualTotalCalc,
    'Annual Variance': r.VarianceAnnual,
    'Annual Utilization %': formatPct2(r.UtilizationAnnual),
    'Total Open PO Value': r.OpenPOVal,
  });

  // PDF and Email exports MUST EXCLUDE YTD columns per user spec
  const pdfHeaders = [
    'Region',
    'Funder ID',
    'Project Id',
    'Project Name',
    'Category Id',
    'Category Name',
    'SOF',
    'Budget Line',
    'Annual Budget',
    'Annual Actual',
    'Annual Variance',
    'Annual Utilization %',
    'Open PO (Pipeline)',
  ];

  const handleExportPdf = () => {
    downloadRowsToPdf(
      'Budget Analysis Report (Annual View)',
      [
        `Project: ${currentProjectName} (${currentProjectId})`,
        `Annual Budget: ${formatINR(totals.annB)} | Annual Actual: ${formatINR(totals.annA)} | Annual Variance: ${formatINR(totals.annV)} | Utilization: ${formatPct2(totals.annU)}`,
      ],
      pdfHeaders,
      projectRows.map((r) => [
        r.Region,
        r['Funder ID'],
        r['Project Id'],
        r['Project Name'],
        normalizeCategoryId(r['Category Id']),
        r['Category Name'] || '',
        r.SOF || '',
        r['Budget Line'],
        formatINR(r.AnnualBudgetCalc),
        formatINR(r.ActualTotalCalc),
        formatINR(r.VarianceAnnual),
        formatPct2(r.UtilizationAnnual),
        formatINR(r.OpenPOVal),
      ]),
      `Budget_Analysis_${currentProjectId || 'Report'}.pdf`,
    );
  };

  const handleExportEmail = () => {
    const groupLines = groupedByBroadCategory.map(
      (g) =>
        `• ${g.group}: Annual Budget ${formatINR(g.annB)} | Annual Actual ${formatINR(g.annA)} | Annual Variance ${formatINR(g.annV)} | Utilization ${formatPct2(g.annU)} | Open PO ${formatINR(g.openPO)}`,
    );
    onEmailExport({
      subject: `Budget Analysis: ${currentProjectName} (${currentProjectId})`,
      body: [
        'MAGIC BUS INDIA FOUNDATION — BUDGET ANALYSIS (ANNUAL SUMMARY)',
        `Project: ${currentProjectName} (${currentProjectId})`,
        `Annual Budget: ${formatINR(totals.annB)}`,
        `Annual Actual: ${formatINR(totals.annA)}`,
        `Annual Variance: ${formatINR(totals.annV)}`,
        `Annual Utilization: ${formatPct2(totals.annU)}`,
        `Total Open PO (Pipeline expenses): ${formatINR(totals.openPO)}`,
        '',
        'Broad Category Breakdown:',
        ...groupLines,
      ].join('\n'),
    });
  };

  return (
    <div className="d-flex flex-column gap-2">
      <div className="mb-card p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <h5 className="fw-bold mb-1">{heading}</h5>
          <div className="text-muted small">
            Includes Category Name, SOF, YTD & Annual columns (2-decimal Utilization %). PDF & Email exports exclude YTD columns.
          </div>
        </div>
        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
            onClick={toggleAllGroups}
            disabled={!groupedByBroadCategory.length}
          >
            {allExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{allExpanded ? 'Collapse Rows' : 'Expand Rows'}</span>
          </button>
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
        searchPlaceholder="Search Region, Category Name, SOF, Budget Line..."
        reportTitle="Budget Analysis Filters"
        onExportExcel={() =>
          downloadRowsToExcel(
            projectRows.map(mapRowFull),
            fullHeaders,
            `Budget_Analysis_${currentProjectId || 'Report'}.xlsx`,
            'Budget Analysis',
          )
        }
        onExportCsv={() =>
          downloadRowsToCsv(
            projectRows.map(mapRowFull),
            fullHeaders,
            `Budget_Analysis_${currentProjectId || 'Report'}.csv`,
          )
        }
        onExportPdf={handleExportPdf}
        onPrint={() => window.print()}
        onExportEmail={handleExportEmail}
      />

      {/* Project Pagination & Active Project Banner */}
      <div className="mb-card p-2">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 px-2 py-2 mb-2 bg-light rounded border">
          <div className="fw-bold text-primary small">
            Project Name: <span className="text-dark">{currentProjectName}</span>
            {currentProjectId && (
              <span className="text-muted ms-2 font-mono-code">| Project ID: {currentProjectId}</span>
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

        <div className="mb-table-scroll">
          <table className="table table-sm table-hover mb-report-table">
            <thead>
              <tr>
                <th>Region</th>
                <th>Funder ID</th>
                <th>Project Id</th>
                <th>Project Name</th>
                <th>Category Id</th>
                <th>Category Name</th>
                <th>SOF</th>
                <th>Budget Line</th>
                <th className="text-end mb-ytd-cell">YTD Budget</th>
                <th className="text-end mb-ytd-cell">YTD Actual</th>
                <th className="text-end mb-ytd-var-cell">YTD Variance</th>
                <th className="text-end">Annual Budget</th>
                <th className="text-end">Annual Actual</th>
                <th className="text-end mb-annual-var-cell">Annual Variance</th>
                <th className="text-center">Annual Util %</th>
                <th className="text-end">Open PO (Pipeline)</th>
              </tr>
            </thead>
            <tbody>
              {groupedByBroadCategory.length === 0 ? (
                <tr>
                  <td colSpan={16} className="text-center text-muted py-4">
                    No budget records match the current report filters or search.
                  </td>
                </tr>
              ) : (
                groupedByBroadCategory.map((grp) => {
                  const isExpanded = expandedGroups.has(grp.group);
                  return (
                    <React.Fragment key={grp.group}>
                      <tr className="mb-group-row">
                        <td colSpan={8}>
                          <button
                            type="button"
                            className={`btn btn-sm py-0 px-1 me-2 ${
                              isExpanded ? 'btn-primary text-white' : 'btn-outline-primary'
                            }`}
                            onClick={() => toggleGroup(grp.group)}
                            aria-label={`Toggle ${grp.group}`}
                          >
                            {isExpanded ? <Minus size={12} /> : <Plus size={12} />}
                          </button>
                          <span>{grp.group}</span>
                          <span className="text-muted fw-normal ms-2 small">
                            ({grp.rows.length} lines)
                          </span>
                        </td>
                        <td className="text-end tabular-nums mb-ytd-cell">{formatINR(grp.ytdB)}</td>
                        <td className="text-end tabular-nums mb-ytd-cell">{formatINR(grp.ytdA)}</td>
                        <td
                          className={`text-end tabular-nums mb-ytd-var-cell ${
                            grp.ytdV < 0 ? 'status-red' : 'status-green'
                          }`}
                        >
                          {formatINR(grp.ytdV)}
                        </td>
                        <td className="text-end tabular-nums">{formatINR(grp.annB)}</td>
                        <td className="text-end tabular-nums">{formatINR(grp.annA)}</td>
                        <td
                          className={`text-end tabular-nums mb-annual-var-cell ${
                            grp.annV < 0 ? 'status-red' : 'status-green'
                          }`}
                        >
                          {formatINR(grp.annV)}
                        </td>
                        <td className="text-center">
                          <span
                            className={`badge tabular-nums ${
                              grp.annU > 100 ? 'mb-badge-red' : 'mb-badge-green'
                            }`}
                          >
                            {formatPct2(grp.annU)}
                          </span>
                        </td>
                        <td className="text-end tabular-nums">{formatINR(grp.openPO)}</td>
                      </tr>

                      {isExpanded &&
                        grp.rows.map((r, i) => (
                          <tr key={`${r['Category Id']}-${i}`}>
                            <td>{r.Region}</td>
                            <td className="font-mono-code">{r['Funder ID']}</td>
                            <td className="font-mono-code">{r['Project Id']}</td>
                            <td>{r['Project Name']}</td>
                            <td className="font-mono-code">{normalizeCategoryId(r['Category Id'])}</td>
                            <td>{r['Category Name'] || ''}</td>
                            <td>{r.SOF || ''}</td>
                            <td>{r['Budget Line']}</td>
                            <td className="text-end tabular-nums mb-ytd-cell">
                              {formatINR(r.YTDBudgetCalc)}
                            </td>
                            <td className="text-end tabular-nums mb-ytd-cell">
                              {formatINR(r.YTDActualCalc)}
                            </td>
                            <td
                              className={`text-end fw-bold tabular-nums mb-ytd-var-cell ${
                                r.YTDVariance < 0 ? 'status-red' : 'status-green'
                              }`}
                            >
                              {formatINR(r.YTDVariance)}
                            </td>
                            <td className="text-end tabular-nums">{formatINR(r.AnnualBudgetCalc)}</td>
                            <td className="text-end tabular-nums">{formatINR(r.ActualTotalCalc)}</td>
                            <td
                              className={`text-end fw-bold tabular-nums mb-annual-var-cell ${
                                r.VarianceAnnual < 0 ? 'status-red' : 'status-green'
                              }`}
                            >
                              {formatINR(r.VarianceAnnual)}
                            </td>
                            <td className="text-center">
                              <span
                                className={`badge tabular-nums ${
                                  r.UtilizationAnnual > 100 ? 'mb-badge-red' : 'mb-badge-green'
                                }`}
                              >
                                {formatPct2(r.UtilizationAnnual)}
                              </span>
                            </td>
                            <td className="text-end tabular-nums">{formatINR(r.OpenPOVal)}</td>
                          </tr>
                        ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            {projectRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={8}>Project Total</td>
                  <td className="text-end tabular-nums mb-ytd-cell">{formatINR(totals.ytdB)}</td>
                  <td className="text-end tabular-nums mb-ytd-cell">{formatINR(totals.ytdA)}</td>
                  <td
                    className={`text-end tabular-nums mb-ytd-var-cell ${
                      totals.ytdV < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(totals.ytdV)}
                  </td>
                  <td className="text-end tabular-nums">{formatINR(totals.annB)}</td>
                  <td className="text-end tabular-nums">{formatINR(totals.annA)}</td>
                  <td
                    className={`text-end tabular-nums mb-annual-var-cell ${
                      totals.annV < 0 ? 'status-red' : 'status-green'
                    }`}
                  >
                    {formatINR(totals.annV)}
                  </td>
                  <td className="text-center">
                    <span
                      className={`badge tabular-nums ${
                        totals.annU > 100 ? 'mb-badge-red' : 'mb-badge-green'
                      }`}
                    >
                      {formatPct2(totals.annU)}
                    </span>
                  </td>
                  <td className="text-end tabular-nums">{formatINR(totals.openPO)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
