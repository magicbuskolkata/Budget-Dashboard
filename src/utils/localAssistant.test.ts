import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProcessedBudgetRow } from '../types/budget';
import { generateLocalAssistantReply } from './localAssistant';

function makeSampleRow(overrides: Partial<ProcessedBudgetRow>): ProcessedBudgetRow {
  return {
    'Sr No.': 1,
    Region: 'ER',
    'Program Type': 'LP',
    'Funder ID': 'F01',
    'Funder Name': 'British Asian Trust -FC',
    'Project Id': 'PR2935',
    'Project Name': 'SIIB Cohort 7 Delhi',
    'Broad Category': 'Salary',
    'Category Id': 'CAT-01',
    'Category Key': 'PR2935||CAT-01',
    'Category Name': 'Mobilizer Salary',
    SOF: 'FCRA',
    'Budget Line': 'Mobilizer (Dedicated Resource)',
    Unit: 'Month',
    Rate: 15000,
    Remarks: '',
    'Broad Category-US': 'Salary',
    'Open PO Value': 50000,
    'Projected Start Date': '01-04-2026',
    'Projected End Date': '31-03-2027',
    'Annual Budget': 1000000,
    'Actual Total': 600000,
    'Budget 01/04/26': 500000,
    'Actual 01/04/26': 300000,
    'Budget 01/05/26': 500000,
    'Actual 01/05/26': 300000,
    AnnualBudgetCalc: 1000000,
    ActualTotalCalc: 600000,
    VarianceAnnual: 400000,
    UtilizationAnnual: 60,
    YTDBudgetCalc: 1000000,
    YTDActualCalc: 600000,
    YTDVariance: 400000,
    YTDUtilization: 60,
    OpenPOVal: 50000,
    ...overrides,
  };
}

const SAMPLE_ROWS: ProcessedBudgetRow[] = [
  makeSampleRow({}),
  makeSampleRow({
    'Sr No.': 2,
    Region: 'WR',
    'Funder Name': 'Zendesk Inc-fc',
    'Project Id': 'PR2961',
    'Project Name': 'Zendesk Adol HO',
    'Broad Category': 'Events',
    'Category Id': 'CAT-02',
    'Budget Line': 'Youth Graduation Ceremony',
    'Annual Budget': 200000,
    'Actual Total': 240000,
    AnnualBudgetCalc: 200000,
    ActualTotalCalc: 240000,
    VarianceAnnual: -40000,
    UtilizationAnnual: 120,
    YTDBudgetCalc: 200000,
    YTDActualCalc: 240000,
    YTDVariance: -40000,
    YTDUtilization: 120,
    OpenPOVal: 0,
  }),
];

const MONTHS = ['01/04/26', '01/05/26'];

test('generateLocalAssistantReply answers executive summary using real INR metrics', () => {
  const reply = generateLocalAssistantReply({
    question: 'Give me an executive summary of total budget, actual spend, variance, and utilization.',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(reply, /₹12,00,000/);
  assert.match(reply, /₹8,40,000/);
  assert.match(reply, /70\.0%/);
});

test('generateLocalAssistantReply answers regional & risk, underspend/overspend, email draft, burn rate, and CSR rules', () => {
  const regionReply = generateLocalAssistantReply({
    question: 'Compare performance across regions and highlight top risk projects.',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(regionReply, /Regional Budget & Utilization Comparison/);
  assert.match(regionReply, /PR2961/);

  const varianceReply = generateLocalAssistantReply({
    question: 'Which budget lines have the largest underspending and overspending?',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(varianceReply, /Top 10 Underspent Budget Lines/);
  assert.match(varianceReply, /Top 10 Overspent Budget Lines/);

  const emailReply = generateLocalAssistantReply({
    question: 'Draft a concise variance update email to funders explaining Open PO commitments.',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(emailReply, /Subject:/);
  assert.match(emailReply, /₹50,000/);

  const burnReply = generateLocalAssistantReply({
    question: 'Analyze monthly spending trends and calculate remaining monthly burn rate needed.',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(burnReply, /Month-by-Month Budget vs Actual Trend/);

  const csrReply = generateLocalAssistantReply({
    question: 'What are India CSR compliance rules under Section 135 for unspent funds?',
    allRows: [],
    dashboardRows: [],
    monthColumns: [],
    dashboardActiveMonths: [],
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(csrReply, /Section 135/);
  assert.match(csrReply, /30 days/);
});

test('generateLocalAssistantReply looks up exact Project IDs and keyword queries locally', () => {
  const projectReply = generateLocalAssistantReply({
    question: 'Show details for PR2935',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(projectReply, /PR2935/);
  assert.match(projectReply, /British Asian Trust -FC/);

  const keywordReply = generateLocalAssistantReply({
    question: 'Check Zendesk expenses',
    allRows: SAMPLE_ROWS,
    dashboardRows: SAMPLE_ROWS,
    monthColumns: MONTHS,
    dashboardActiveMonths: MONTHS,
    showingAllProjects: true,
    activeLabel: 'Main Dashboard',
  });
  assert.match(keywordReply, /Youth Graduation Ceremony/);
});
