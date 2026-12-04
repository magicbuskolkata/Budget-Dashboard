import React, { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  developerName?: string;
  appVersion?: string;
}

type HelpTab = 'user-guide' | 'kpi-definitions' | 'calculation-logic' | 'data-structure' | 'about-dashboard';

export const HelpModal: React.FC<HelpModalProps> = ({
  open,
  onClose,
  developerName = 'Sanju Kr. Mallik',
  appVersion = '4.0.0',
}) => {
  const [tab, setTab] = useState<HelpTab>('user-guide');

  if (!open) return null;

  return (
    <div
      className="modal d-block"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1090 }}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content border-0 shadow-lg">
          <div className="modal-header py-2 px-3 bg-primary text-white">
            <h6 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
              <HelpCircle size={17} />
              <span>Help & Documentation</span>
            </h6>
            <button
              type="button"
              className="btn btn-sm btn-link text-white p-0"
              onClick={onClose}
              aria-label="Close Help"
            >
              <X size={18} />
            </button>
          </div>

          <div className="px-3 pt-2 border-bottom bg-light">
            <ul className="nav nav-tabs border-bottom-0 small">
              {[
                { id: 'user-guide', label: 'User Guide' },
                { id: 'kpi-definitions', label: 'KPI Definitions' },
                { id: 'calculation-logic', label: 'Calculation Logic' },
                { id: 'data-structure', label: 'Data Structure' },
                { id: 'about-dashboard', label: 'About System' },
              ].map((item) => (
                <li className="nav-item" key={item.id}>
                  <button
                    type="button"
                    className={`nav-link py-1 px-2 ${tab === item.id ? 'active fw-bold' : 'text-secondary'}`}
                    onClick={() => setTab(item.id as HelpTab)}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="modal-body p-3 small">
            {tab === 'user-guide' && (
              <div>
                <h6 className="fw-bold">1. Automatic Live Data Sync &amp; Refresh</h6>
                <ol>
                  <li>When you open the website, the Dashboard automatically connects to the configured Google Apps Script gateway to fetch the latest Excel workbooks from Google Drive — no Google login or account is required.</li>
                  <li>Background sync runs automatically every <strong>1 minute</strong> (and on tab focus), updating dashboard numbers automatically whenever any Excel workbook in Google Drive changes.</li>
                  <li>Click <strong>Refresh Data</strong> anytime in the top bar for an immediate live check.</li>
                </ol>
                <h6 className="fw-bold">2. Dashboard Smart Filters vs Report Filters</h6>
                <ol>
                  <li>On the <strong>Main Dashboard</strong>, click the <strong>Smart Filters</strong> button to show or hide Smart Filters. Smart Filters control only the Main Dashboard.</li>
                  <li>Every other report module (Project Summary, Project Status, Budget Analysis, PIP Statement, Broad Category, Monthly Trend, Management Report, Budget vs Actual) has its own independent <strong>Report Filters</strong> panel and <strong>Global Search</strong> box.</li>
                </ol>
                <h6 className="fw-bold">3. Exports & Email</h6>
                <p>Use Excel, CSV, PDF, Print, or Email buttons on any report toolbar. Budget Analysis PDF and Email exports automatically exclude YTD columns to highlight Annual metrics.</p>
              </div>
            )}

            {tab === 'kpi-definitions' && (
              <table className="table table-bordered table-sm mb-0">
                <thead className="table-light">
                  <tr>
                    <th>KPI</th>
                    <th>Definition</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Total Projects</td><td>Unique Project IDs included after reporting-period overlap and Smart Filters.</td></tr>
                  <tr><td>Total YTD Budget</td><td>Sum of monthly Budget columns across the selected Month From to Month To range.</td></tr>
                  <tr><td>Total YTD Actual Spend</td><td>Sum of monthly Actual columns across the selected Month From to Month To range.</td></tr>
                  <tr><td>Total YTD Variance</td><td>YTD Budget minus YTD Actual.</td></tr>
                  <tr><td>YTD Utilization %</td><td>(YTD Actual ÷ YTD Budget) × 100.</td></tr>
                  <tr><td>Total Annual Budget</td><td>Sum of sheet Annual Budget across filtered rows.</td></tr>
                  <tr><td>Total Annual Actual Spend</td><td>Sum of all monthly Actual columns across filtered rows.</td></tr>
                  <tr><td>Total Annual Variance</td><td>Annual Budget minus Annual Actual.</td></tr>
                  <tr><td>Annual Utilization %</td><td>(Annual Actual ÷ Annual Budget) × 100.</td></tr>
                </tbody>
              </table>
            )}

            {tab === 'calculation-logic' && (
              <div>
                <h6 className="fw-bold">Project Inclusion (Reporting Period Overlap)</h6>
                <p>A project is included when its Projected Start Date ≤ Month To end and Projected End Date ≥ Month From start. Projects ending before Month From are excluded.</p>
                <h6 className="fw-bold">PIP Projected Dates Rule</h6>
                <p>PIP Projected Start/End Dates are sourced exclusively from Excel workbooks whose filename begins with <code>Budget Vs Actual</code>.</p>
                <h6 className="fw-bold">Canonical Consolidation</h6>
                <p>Records are merged canonically by <code>Project Id || Category Id</code>. Workbooks are sorted newest-first by month-year filename weight so latest file values take precedence.</p>
                <h6 className="fw-bold">Indian Financial Year Quarters</h6>
                <p>Q1: Apr–Jun · Q2: Jul–Sep · Q3: Oct–Dec · Q4: Jan–Mar.</p>
              </div>
            )}

            {tab === 'data-structure' && (
              <div>
                <p>Required folder files: <code>Funder List.xlsx</code> (with a <em>Project List</em> sheet containing <em>Project Id</em> and <em>Status</em>) alongside one or more budget Excel files (<code>.xlsx</code>, <code>.xls</code>, <code>.xlsm</code>).</p>
                <ul>
                  <li>Region, Program Type, Funder ID, Funder Name</li>
                  <li>Project Id, Project Name, Projected Start Date, Projected End Date</li>
                  <li>Broad Category, Category Id, Category Name, SOF (Source of Fund), Budget Line</li>
                  <li>Annual Budget, Monthly Budget &lt;Month&gt; / Actual &lt;Month&gt;, Total Open PO Value</li>
                </ul>
              </div>
            )}

            {tab === 'about-dashboard' && (
              <div>
                <h6 className="fw-bold">Magic Bus Budget Monitoring System</h6>
                <p>Enterprise financial monitoring and PWA application built for <strong>Magic Bus India Foundation</strong>, preserving 100% of original financial formulas, Excel/Google Drive ingestion rules, and reporting outputs in a modern responsive workspace.</p>
                <div className="p-2 rounded bg-light border small">
                  <div><strong>Developer:</strong> {developerName}</div>
                  <div><strong>Apps Script Version:</strong> {appVersion}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
