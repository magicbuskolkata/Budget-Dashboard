export type AppModuleId =
  | 'dashboard'
  | 'project-summary'
  | 'project-status'
  | 'budget-analysis'
  | 'pip-statement'
  | 'broad-category'
  | 'monthly-trend'
  | 'management-report'
  | 'budget-vs-actual'
  | 'data-sync';

export type ManagementReportTab =
  | 'project'
  | 'region'
  | 'funder'
  | 'top10'
  | 'underutilization'
  | 'overspend';

export type DataSourceMode = 'gdrive' | 'local';

export type ColorTheme = 'ocean' | 'slate' | 'indigo' | 'espresso';

export const THEME_PALETTES: Record<
  ColorTheme,
  {
    label: string;
    swatch: string;
    primary: string;
    secondary: string;
    cumulativeBudget: string;
    metaThemeColor: string;
  }
> = {
  ocean: {
    label: 'Midnight & Teal',
    swatch: '#087c7e',
    primary: '#087c7e',
    secondary: '#dca02a',
    cumulativeBudget: '#04253b',
    metaThemeColor: '#04253b',
  },
  slate: {
    label: 'Nordic Slate',
    swatch: '#2d5f8b',
    primary: '#2d5f8b',
    secondary: '#4a90a4',
    cumulativeBudget: '#1f4363',
    metaThemeColor: '#2d5f8b',
  },
  indigo: {
    label: 'Dusk Indigo',
    swatch: '#475299',
    primary: '#475299',
    secondary: '#4d88b5',
    cumulativeBudget: '#31396e',
    metaThemeColor: '#475299',
  },
  espresso: {
    label: 'Warm Mauve',
    swatch: '#7c4357',
    primary: '#7c4357',
    secondary: '#56687a',
    cumulativeBudget: '#592c3c',
    metaThemeColor: '#7c4357',
  },
};

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface BudgetRow {
  'Sr No.': number;
  Region: string;
  'Program Type': string;
  'Funder ID': string;
  'Funder Name': string;
  'Project Id': string;
  'Project Name': string;
  'Broad Category': string;
  'Category Id': string;
  'Category Key': string;
  'Category Name': string;
  SOF: string;
  'Budget Line': string;
  Unit: string;
  Rate: string | number;
  Remarks: string;
  'Broad Category-US': string;
  'Open PO Value': number;
  'Projected Start Date': string;
  'Projected End Date': string;
  'Annual Budget': number;
  'Actual Total': number;
  [key: string]: string | number;
}

export interface ProcessedBudgetRow extends BudgetRow {
  AnnualBudgetCalc: number;
  ActualTotalCalc: number;
  VarianceAnnual: number;
  UtilizationAnnual: number;
  YTDBudgetCalc: number;
  YTDActualCalc: number;
  YTDVariance: number;
  YTDUtilization: number;
  OpenPOVal: number;
}

export interface ProjectDateInfo {
  startDate: Date;
  endDate: Date;
  startRaw: string;
  endRaw: string;
}

export interface FunderProjectMeta {
  name: string;
  startDate: string;
  endDate: string;
}

export interface BudgetDateMeta {
  startDate: string | number | Date;
  endDate: string | number | Date;
  sourceFile: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size: string;
  md5Checksum: string;
}

export interface StoredDatasetPayload {
  allParsedDataset: BudgetRow[];
  funderDataset: BudgetRow[];
  monthColumns: string[];
  activeProjectIds: string[];
  funderProjectMapping: Array<[string, FunderProjectMeta]>;
  budgetProjectDateMapping: Array<[string, BudgetDateMeta]>;
  showingAllProjects: boolean;
  fileCount: string;
  lastRefresh: string;
  folderName: string;
  driveFileManifest?: DriveFileMeta[] | null;
  appsScriptVersion?: string;
  appsScriptDeveloper?: string;
}

export interface FilterState {
  monthFrom: string;
  monthTo: string;
  region: string[];
  programType: string[];
  funder: string[];
  projectId: string[];
  projectName: string[];
  broadCategory: string[];
  category: string[];
  budgetLine: string[];
}

export type FilterFieldKey =
  | 'Region'
  | 'Program Type'
  | 'Funder Name'
  | 'Project Id'
  | 'Project Name'
  | 'Broad Category'
  | 'Category Name'
  | 'Budget Line';

export type FilterStateProp =
  | 'region'
  | 'programType'
  | 'funder'
  | 'projectId'
  | 'projectName'
  | 'broadCategory'
  | 'category'
  | 'budgetLine';

export interface DashboardAggregate {
  projectIds: Set<string>;
  ytdBudget: number;
  ytdActual: number;
  ytdVariance: number;
  ytdUtilization: number;
  annualBudget: number;
  annualActual: number;
  annualVariance: number;
  annualUtilization: number;
  openPO: number;
  monthlyBudget: Record<string, number>;
  monthlyActual: Record<string, number>;
  categoryTotals: Map<string, { label: string; value: number }>;
  budgetLineTotals: Map<string, { budget: number; actual: number }>;
}

export interface ToastNotice {
  id: string;
  variant: 'success' | 'danger' | 'warning' | 'info';
  title: string;
  message: string;
}
