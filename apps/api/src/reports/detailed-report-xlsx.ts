// Excel download of a detailed report (owner request 2026-12-12 "excel download"): one sheet with the title, location,
// period, and key figures, then each table under its own bold title, with the header row shaded, amounts and counts stored
// as numbers, and the totals row in bold.
import type { DetailedReport, ReportColumnKind } from '@hms/shared';
import { toXlsxRows, type XlsxRow } from '../data-transfer/xlsx.js';

const NUMERIC: ReadonlySet<ReportColumnKind> = new Set(['money', 'number', 'percent']);

// File name of the download, for example "monthly-gst-statement-2026-11.xlsx".
export function reportFileName(report: DetailedReport): string {
  const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}-${report.month ?? `${report.from}-to-${report.to}`}.xlsx`;
}

// Builds the workbook.
export function reportWorkbook(report: DetailedReport): Buffer {
  const period = report.month ? `Month: ${report.month} (${report.from} to ${report.to})` : `From ${report.from} to ${report.to}`;
  const rows: XlsxRow[] = [
    { cells: [report.title], style: 2 },
    { cells: [`${report.location.name}${report.location.taxNumber ? ` · GSTIN ${report.location.taxNumber}` : ''}`] },
    { cells: [period] },
    { cells: [`Amounts in ${report.location.currencyCode}`] },
    { cells: [] },
    { cells: ['Key figures'], style: 2 },
    ...report.summary.map((item) => ({ cells: [item.label, item.value], numeric: NUMERIC.has(item.kind) ? new Set([1]) : undefined })),
  ];
  for (const section of report.sections) {
    const numeric = new Set(section.columns.flatMap((column, index) => (NUMERIC.has(column.kind) ? [index] : [])));
    rows.push({ cells: [] }, { cells: [section.title], style: 2 }, { cells: section.columns.map((column) => column.label), style: 1 });
    if (section.rows.length === 0) rows.push({ cells: [section.empty] });
    for (const row of section.rows) rows.push({ cells: row, numeric });
    if (section.totals) rows.push({ cells: section.totals, style: 2, numeric });
  }
  if (report.notes.length) rows.push({ cells: [] }, ...report.notes.map((note) => ({ cells: [note] })));
  return toXlsxRows(report.title, rows);
}
