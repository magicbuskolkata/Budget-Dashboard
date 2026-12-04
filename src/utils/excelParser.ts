import * as XLSX from 'xlsx';
import type {
  BudgetDateMeta,
  BudgetRow,
  FunderProjectMeta,
  StoredDatasetPayload,
} from '../types/budget';
import { getCategoryKey, normalizeCategoryId, parseDDMMYY } from './budgetEngine';

export interface ParsedExcelFileResult {
  filename: string;
  startWeight: number;
  data: Record<string, unknown>[];
}

export function isValidExcelFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm');
}

export function parseFileStartWeight(filename: string): number {
  const regex = /([A-Za-z]{3})(\d{4})/g;
  const matches = [...filename.matchAll(regex)];
  if (matches && matches.length > 0) {
    const monthStr = matches[0][1];
    const year = parseInt(matches[0][2], 10);
    const monthMap: Record<string, number> = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12,
    };
    const monthNum = monthMap[monthStr.toLowerCase()] || 1;
    return year * 12 + monthNum;
  }
  return 0;
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return file.arrayBuffer();
}

export function parseFunderListBuffer(buffer: ArrayBuffer): {
  activeProjectIds: Set<string>;
  funderProjectMapping: Map<string, FunderProjectMeta>;
} {
  const data = new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', dense: true });

  const projectListSheetName = workbook.SheetNames.find(
    (s) => s.toLowerCase().trim() === 'project list' || s.toLowerCase().includes('project list'),
  );
  if (!projectListSheetName) {
    throw new Error('The Project List sheet was not found in Funder List.xlsx.');
  }

  const worksheet = workbook.Sheets[projectListSheetName];
  const funderJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  if (!funderJson || funderJson.length === 0) {
    throw new Error('The Project List sheet was not found or is empty in Funder List.xlsx.');
  }

  const keys = Object.keys(funderJson[0]);
  const projectIdKey = keys.find((k) =>
    ['project id', 'project_id', 'projectid'].includes(k.toLowerCase().trim()),
  );
  const statusKey = keys.find((k) => k.toLowerCase().trim() === 'status');
  if (!projectIdKey || !statusKey) {
    throw new Error('The Project List sheet in Funder List.xlsx is missing Project Id or Status.');
  }

  const projectNameKey = keys.find((k) =>
    ['project name', 'project_name', 'projectname'].includes(k.toLowerCase().trim()),
  );
  const projectedStartKey = keys.find((k) =>
    ['projected start date', 'start date', 'start_date'].includes(k.toLowerCase().trim()),
  );
  const projectedEndKey = keys.find((k) =>
    ['projected end date', 'end date', 'end_date'].includes(k.toLowerCase().trim()),
  );

  const activeProjectIds = new Set<string>();
  const funderProjectMapping = new Map<string, FunderProjectMeta>();

  funderJson.forEach((row) => {
    const status = String(row[statusKey] || '').trim().toLowerCase();
    if (status === 'active') {
      const pId = String(row[projectIdKey] || '').trim();
      if (pId) {
        activeProjectIds.add(pId);
        const pName = projectNameKey ? String(row[projectNameKey] || '').trim() : '';
        const pStart = projectedStartKey ? String(row[projectedStartKey] || '').trim() : '';
        const pEnd = projectedEndKey ? String(row[projectedEndKey] || '').trim() : '';
        funderProjectMapping.set(pId, { name: pName, startDate: pStart, endDate: pEnd });
      }
    }
  });

  return { activeProjectIds, funderProjectMapping };
}

export function processMultipleFilesData(
  fileResults: ParsedExcelFileResult[],
  activeProjectIdsSet: Set<string>,
  funderProjectMapping: Map<string, FunderProjectMeta>,
): {
  allParsedDataset: BudgetRow[];
  funderDataset: BudgetRow[];
  monthColumns: string[];
  budgetProjectDateMapping: Map<string, BudgetDateMeta>;
} {
  const monthKeysSet = new Set<string>();
  fileResults.forEach((fileObj) => {
    if (fileObj.data && fileObj.data.length > 0) {
      Object.keys(fileObj.data[0]).forEach((key) => {
        if (key.startsWith('Budget ') && key !== 'Annual Budget') {
          const mName = key.replace('Budget ', '').trim();
          if (mName.toLowerCase() !== 'line' && mName.toLowerCase() !== 'total') {
            monthKeysSet.add(mName);
          }
        }
      });
    }
  });

  const monthColumns = Array.from(monthKeysSet).sort(
    (a, b) => parseDDMMYY(a).getTime() - parseDDMMYY(b).getTime(),
  );
  fileResults.sort((a, b) => b.startWeight - a.startWeight);

  // PIP Projected Start/End Dates sourced ONLY from files starting with 'Budget Vs Actual'
  const budgetProjectDateMapping = new Map<string, BudgetDateMeta>();
  const pipDateFiles = fileResults.filter((fileObj) =>
    /^\s*Budget\s+Vs\s+Actual/i.test(String(fileObj.filename || '')),
  );

  pipDateFiles.forEach((fileObj) => {
    (fileObj.data || []).forEach((row) => {
      const projectId = String(
        row['Project Id'] ?? row.ProjectId ?? row['Project ID'] ?? '',
      ).trim();
      if (!projectId) return;

      const keys = Object.keys(row);
      const findKey = (aliases: string[]) =>
        keys.find((k) => aliases.includes(String(k).toLowerCase().trim()));

      const startKey = findKey([
        'projected start date',
        'projected start',
        'start date',
        'start_date',
      ]);
      const endKey = findKey(['projected end date', 'projected end', 'end date', 'end_date']);

      const startValue = startKey ? (row[startKey] as string | number | Date) : '';
      const endValue = endKey ? (row[endKey] as string | number | Date) : '';

      if (!budgetProjectDateMapping.has(projectId)) {
        budgetProjectDateMapping.set(projectId, {
          startDate: startValue,
          endDate: endValue,
          sourceFile: fileObj.filename,
        });
      } else {
        const existing = budgetProjectDateMapping.get(projectId)!;
        if (!existing.startDate && startValue) existing.startDate = startValue;
        if (!existing.endDate && endValue) existing.endDate = endValue;
      }
    });
  });

  interface InternalMergedLine {
    'Sr No.': number;
    Region: string;
    'Program Type': string;
    'Funder ID': string;
    'Funder Name': string;
    'Project Id': string;
    'Project Name': string;
    'Broad Category': string;
    'Category Id': string;
    'Category Name': string;
    SOF: string;
    'Budget Line': string;
    Unit: string;
    Rate: string | number;
    Remarks: string;
    'Broad Category-US': string;
    'Open PO Value': number;
    'Sheet Annual Budget': number;
    'Projected Start Date': string;
    'Projected End Date': string;
    monthsData: Record<string, { budget: number; actual: number; sourceFile: string }>;
  }

  const lineMap = new Map<string, InternalMergedLine>();
  const categoryIdentityMap = new Map<
    string,
    { 'Category Name': string; 'Broad Category': string }
  >();

  fileResults.forEach((fileObj) => {
    fileObj.data.forEach((row) => {
      const region = String(row.Region || 'Unassigned');
      const programType = String(row['Program Type'] || row.ProgramType || 'Unassigned');
      const funderId = String(row['Funder ID'] || row.FunderId || 'Unassigned');
      const funderName = String(row['Funder Name'] || 'Unassigned');
      const projectId = String(
        row['Project Id'] ?? row.ProjectId ?? row['Project ID'] ?? 'Unassigned',
      ).trim();
      const projectName = String(row['Project Name'] || 'Unassigned').trim();
      const broadCategory = String(
        row['Broad Category'] || row['Broad Category-US'] || 'Unassigned',
      ).trim();
      const categoryId = normalizeCategoryId(
        row['Category ID'] ?? row['Category Id'] ?? row.CategoryId ?? 'Unassigned',
      );
      const categoryName = String(row['Category Name'] || 'Unassigned').trim();
      const sof = String(
        row.SOF ??
          row.Sof ??
          row['Source of Fund'] ??
          row['Source Of Fund'] ??
          row['Source of Funds'] ??
          row['Source Of Funds'] ??
          '',
      ).trim();

      const categoryKey = getCategoryKey(projectId, categoryId);
      if (!categoryIdentityMap.has(categoryKey)) {
        categoryIdentityMap.set(categoryKey, {
          'Category Name': categoryName || 'Unassigned',
          'Broad Category': broadCategory || 'Unassigned',
        });
      }

      const canonicalCategory = categoryIdentityMap.get(categoryKey)!;
      const budgetLine = String(row['Budget Line'] || 'Unassigned');
      const openPO =
        parseFloat(
          String(
            row['Total Open PO Value'] ??
              row['Open PO Value'] ??
              row['Open PO'] ??
              row.OpenPO ??
              0,
          ),
        ) || 0;
      const sheetAnnualBudget =
        parseFloat(String(row['Annual Budget'] ?? row.AnnualBudget ?? 0)) || 0;
      const sheetStartDate = String(row['Projected Start Date'] ?? row['Start Month'] ?? '');
      const sheetEndDate = String(row['Projected End Date'] ?? row['End Month'] ?? '');

      const compositeKey = categoryKey;

      if (!lineMap.has(compositeKey)) {
        lineMap.set(compositeKey, {
          'Sr No.':
            parseInt(String(row['Sr No.'] ?? row.SrNo ?? row.Sr_No ?? lineMap.size + 1), 10) ||
            lineMap.size + 1,
          Region: region,
          'Program Type': programType,
          'Funder ID': funderId,
          'Funder Name': funderName,
          'Project Id': projectId,
          'Project Name': projectName,
          'Broad Category': canonicalCategory['Broad Category'],
          'Category Id': categoryId,
          'Category Name': canonicalCategory['Category Name'],
          SOF: sof,
          'Budget Line': budgetLine,
          Unit: String(row.Unit ?? row.UOM ?? row['Unit of Measure'] ?? '').trim(),
          Rate: (row.Rate ?? row['Unit Rate'] ?? '') as string | number,
          Remarks: String(row.Remarks ?? row.Remark ?? '').trim(),
          'Broad Category-US': String(
            row['Broad Category-US'] ?? row['Broad Category'] ?? 'Unassigned',
          ).trim(),
          'Open PO Value': openPO,
          'Sheet Annual Budget': sheetAnnualBudget,
          'Projected Start Date': sheetStartDate,
          'Projected End Date': sheetEndDate,
          monthsData: {},
        });
      }

      const lineObj = lineMap.get(compositeKey)!;

      if (!lineObj['Sheet Annual Budget'] && sheetAnnualBudget) {
        lineObj['Sheet Annual Budget'] = sheetAnnualBudget;
      }
      if (!lineObj['Projected Start Date'] && sheetStartDate) {
        lineObj['Projected Start Date'] = sheetStartDate;
      }
      if (!lineObj['Projected End Date'] && sheetEndDate) {
        lineObj['Projected End Date'] = sheetEndDate;
      }
      if (
        (!lineObj['Budget Line'] || lineObj['Budget Line'] === 'Unassigned') &&
        budgetLine &&
        budgetLine !== 'Unassigned'
      ) {
        lineObj['Budget Line'] = budgetLine;
      }
      if (!lineObj.SOF && sof) lineObj.SOF = sof;
      if (!lineObj.Unit && (row.Unit || row.UOM || row['Unit of Measure'])) {
        lineObj.Unit = String(row.Unit ?? row.UOM ?? row['Unit of Measure']).trim();
      }
      if (!lineObj.Rate && (row.Rate ?? row['Unit Rate']) !== undefined) {
        lineObj.Rate = (row.Rate ?? row['Unit Rate']) as string | number;
      }
      if (!lineObj.Remarks && (row.Remarks || row.Remark)) {
        lineObj.Remarks = String(row.Remarks ?? row.Remark).trim();
      }
      if (!lineObj['Broad Category-US'] && (row['Broad Category-US'] || row['Broad Category'])) {
        lineObj['Broad Category-US'] = String(
          row['Broad Category-US'] || row['Broad Category'],
        ).trim();
      }

      monthColumns.forEach((m) => {
        const bKey = `Budget ${m}`;
        const aKey = `Actual ${m}`;
        if (row[bKey] !== undefined && row[bKey] !== null && lineObj.monthsData[m] === undefined) {
          lineObj.monthsData[m] = {
            budget: parseFloat(String(row[bKey])) || 0,
            actual: parseFloat(String(row[aKey])) || 0,
            sourceFile: fileObj.filename,
          };
        }
      });
    });
  });

  const allParsedDataset: BudgetRow[] = [];
  let counter = 1;
  lineMap.forEach((lineObj) => {
    const rowRecord: BudgetRow = {
      'Sr No.': counter++,
      Region: lineObj.Region,
      'Program Type': lineObj['Program Type'],
      'Funder ID': lineObj['Funder ID'],
      'Funder Name': lineObj['Funder Name'],
      'Project Id': lineObj['Project Id'],
      'Project Name': lineObj['Project Name'],
      'Broad Category': lineObj['Broad Category'],
      'Category Id': normalizeCategoryId(lineObj['Category Id']),
      'Category Key': getCategoryKey(lineObj['Project Id'], lineObj['Category Id']),
      'Category Name': lineObj['Category Name'],
      SOF: lineObj.SOF || '',
      'Budget Line': lineObj['Budget Line'],
      Unit: lineObj.Unit || '',
      Rate: lineObj.Rate ?? '',
      Remarks: lineObj.Remarks || '',
      'Broad Category-US': lineObj['Broad Category-US'] || lineObj['Broad Category'] || '',
      'Open PO Value': lineObj['Open PO Value'],
      'Projected Start Date': lineObj['Projected Start Date'],
      'Projected End Date': lineObj['Projected End Date'],
      'Annual Budget': lineObj['Sheet Annual Budget'] || 0,
      'Actual Total': 0,
    };

    let computedAnnualActual = 0;
    monthColumns.forEach((m) => {
      const mData = lineObj.monthsData[m];
      const bVal = mData ? mData.budget : 0;
      const aVal = mData ? mData.actual : 0;
      rowRecord[`Budget ${m}`] = bVal;
      rowRecord[`Actual ${m}`] = aVal;
      computedAnnualActual += aVal;
    });

    rowRecord['Actual Total'] = computedAnnualActual;
    allParsedDataset.push(rowRecord);
  });

  if (allParsedDataset.length === 0) {
    throw new Error('No data records found in Excel files.');
  }

  allParsedDataset.forEach((item) => {
    const pId = String(item['Project Id']).trim();
    if (funderProjectMapping.has(pId)) {
      const info = funderProjectMapping.get(pId)!;
      if (info.name) item['Project Name'] = info.name;
      if (info.startDate && !item['Projected Start Date']) item['Projected Start Date'] = info.startDate;
      if (info.endDate && !item['Projected End Date']) item['Projected End Date'] = info.endDate;
    }
  });

  const funderDataset = allParsedDataset.filter((item) =>
    activeProjectIdsSet.has(String(item['Project Id']).trim()),
  );

  return {
    allParsedDataset,
    funderDataset,
    monthColumns,
    budgetProjectDateMapping,
  };
}

export async function processExcelFiles(
  filesArray: File[],
  options: {
    folderName: string;
    driveFileManifest?: StoredDatasetPayload['driveFileManifest'];
    onProgress?: (percent: number, statusText: string) => void;
  },
): Promise<StoredDatasetPayload> {
  if (!filesArray.length) {
    throw new Error('No Excel files selected.');
  }

  const onProgress = options.onProgress;
  onProgress?.(5, 'Locating and reading Funder List.xlsx...');

  const funderFile = filesArray.find(
    (f) => f.name.toLowerCase().includes('funder list') || f.name.toLowerCase() === 'funder list.xlsx',
  );
  if (!funderFile) {
    throw new Error('Funder List.xlsx was not found in the selected folder.');
  }

  const funderBuffer = await readFileAsArrayBuffer(funderFile);
  const { activeProjectIds, funderProjectMapping } = parseFunderListBuffer(funderBuffer);

  const budgetFiles = filesArray.filter((f) => f !== funderFile);
  if (!budgetFiles.length) {
    throw new Error('No budget Excel files found alongside Funder List.xlsx.');
  }

  onProgress?.(15, `Parsing ${budgetFiles.length} budget Excel file(s)...`);

  const fileResults: ParsedExcelFileResult[] = [];
  for (let i = 0; i < budgetFiles.length; i++) {
    const file = budgetFiles[i];
    const buf = await readFileAsArrayBuffer(file);
    const data = new Uint8Array(buf);
    const workbook = XLSX.read(data, { type: 'array', dense: true });
    const firstSheetName = workbook.SheetNames[0];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[firstSheetName],
      { defval: 0 },
    );
    fileResults.push({
      filename: file.name,
      startWeight: parseFileStartWeight(file.name),
      data: json,
    });
    const pct = Math.round(15 + ((i + 1) / budgetFiles.length) * 70);
    onProgress?.(pct, `Parsed ${i + 1} of ${budgetFiles.length} budget file(s)...`);
    // Yield to browser paint loop between workbooks
    await new Promise((r) => setTimeout(r, 0));
  }

  onProgress?.(90, 'Consolidating records and PIP dates...');
  const processed = processMultipleFilesData(
    fileResults,
    activeProjectIds,
    funderProjectMapping,
  );

  const now = new Date();
  const dateTimeStr = `${now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}, ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

  onProgress?.(98, 'Saving dataset to browser storage...');

  return {
    allParsedDataset: processed.allParsedDataset,
    funderDataset: processed.funderDataset,
    monthColumns: processed.monthColumns,
    activeProjectIds: Array.from(activeProjectIds),
    funderProjectMapping: Array.from(funderProjectMapping.entries()),
    budgetProjectDateMapping: Array.from(processed.budgetProjectDateMapping.entries()),
    showingAllProjects: true,
    fileCount: String(filesArray.length),
    lastRefresh: dateTimeStr,
    folderName: options.folderName || 'Uploaded Data',
    driveFileManifest: options.driveFileManifest || null,
  };
}
