import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export const ACCOUNTING_XLSX_FORMAT = '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)';
const AMOUNT_HEADER_PATTERN =
  /(budget|actual|variance|spend|spent|open po|pipeline|underspent|balance|commitment|expenditure|rate)/i;

export function xlsxAccountingNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = String(value);
  const cleaned = raw.replace(/[₹,\s]/g, '').replace(/[()]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return raw.includes('(') ? -Math.abs(n) : n;
}

export function applyAccountingFormats(ws: XLSX.WorkSheet, headerRow = 0): void {
  const ref = ws['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let c = range.s.c; c <= range.e.c; c++) {
    const hCell = ws[XLSX.utils.encode_cell({ r: headerRow, c })];
    const header = String(hCell?.v ?? '');
    if (!AMOUNT_HEADER_PATTERN.test(header) || /%|utilization/i.test(header)) continue;
    for (let r = headerRow + 1; r <= range.e.r; r++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) continue;
      const n = xlsxAccountingNumber(cell.v);
      if (n !== null) {
        cell.v = n;
        cell.t = 'n';
        cell.z = ACCOUNTING_XLSX_FORMAT;
      }
    }
  }
}

export function downloadRowsToExcel(
  rows: Array<Record<string, unknown>>,
  headers: string[],
  fileName: string,
  sheetName = 'Report',
): void {
  const aoa: unknown[][] = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ''))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  applyAccountingFormats(ws, 0);
  ws['!cols'] = headers.map((h) => ({ wch: Math.min(34, Math.max(12, String(h).length + 3)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
  XLSX.writeFile(wb, fileName);
}

export function downloadAoaToExcel(
  aoa: unknown[][],
  fileName: string,
  sheetName = 'Report',
  headerRow = 0,
): void {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  applyAccountingFormats(ws, headerRow);
  const colCount = aoa[headerRow]?.length || aoa[0]?.length || 1;
  ws['!cols'] = Array.from({ length: colCount }, (_, i) => ({
    wch: i === 4 || i === 9 ? 26 : 16,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
  XLSX.writeFile(wb, fileName);
}

export function downloadRowsToCsv(
  rows: Array<Record<string, unknown>>,
  headers: string[],
  fileName: string,
): void {
  const aoa: unknown[][] = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ''))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

export function downloadAoaToCsv(aoa: unknown[][], fileName: string): void {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

export function downloadRowsToPdf(
  title: string,
  subtitleLines: string[],
  headers: string[],
  rows: Array<Array<string | number>>,
  fileName: string,
  orientation: 'landscape' | 'portrait' = 'landscape',
): void {
  const doc = new jsPDF({
    orientation,
    unit: 'pt',
    format: headers.length > 12 ? 'a3' : 'a4',
  });

  doc.setFontSize(13);
  doc.setTextColor(10, 75, 154);
  doc.text(title, 32, 34);

  let startY = 48;
  if (subtitleLines.length > 0) {
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    subtitleLines.forEach((line, idx) => {
      doc.text(line, 32, startY + idx * 12);
    });
    startY += subtitleLines.length * 12 + 8;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows.map((r) => r.map((v) => String(v ?? ''))),
    styles: {
      fontSize: headers.length > 14 ? 6.5 : 7.5,
      cellPadding: 3,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [10, 75, 154],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 28, right: 28, bottom: 28 },
  });

  doc.save(fileName);
}

export interface EmailPayload {
  subject: string;
  body: string;
}

export function buildOutlookComposeUrl(payload: EmailPayload): string {
  const subject = encodeURIComponent(payload.subject);
  const body = encodeURIComponent(payload.body);
  return `https://outlook.office.com/mail/deeplink/compose?subject=${subject}&body=${body}`;
}

export function buildGmailComposeUrl(payload: EmailPayload): string {
  const su = encodeURIComponent(payload.subject);
  const body = encodeURIComponent(payload.body);
  return `https://mail.google.com/mail/?view=cm&fs=1&su=${su}&body=${body}`;
}

export function buildMailtoUrl(payload: EmailPayload): string {
  const subject = encodeURIComponent(payload.subject);
  const body = encodeURIComponent(payload.body);
  return `mailto:?subject=${subject}&body=${body}`;
}
