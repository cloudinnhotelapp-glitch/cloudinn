// Prints an export as a PDF report (owner request 2026-11-19: an Excel, PDF, and Import button on each list): the table
// from the API is laid out on landscape A4 pages with the business, title, location, and the time it was made, and the
// browser's print dialog opens, where "Save as PDF" saves it. Printing through the browser (as the attendance and salary
// reports already do) keeps every script and the ₹ sign readable and needs no extra library. Text is escaped, so
// nothing from the data can run as markup.
import type { DataExportTable } from '@hms/shared';
import { formatDateTime } from '@/lib/format';

// Id of the hidden frame the report is printed from (one at a time; it is replaced on the next print).
export const PRINT_FRAME_ID = 'data-export-print-frame';

// Escapes text for HTML.
function html(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Builds the report page.
export function reportHtml(table: DataExportTable): string {
  const numeric = new Set(table.numericColumns);
  const cells = (values: string[], tag: 'th' | 'td') => values.map((value, i) => `<${tag}${numeric.has(i) ? ' class="num"' : ''}>${html(value)}</${tag}>`).join('');
  const body = table.rows.length > 0 ? table.rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('') : `<tr><td colspan="${table.header.length}" class="empty">No records.</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${html(`${table.title} – ${table.business}`)}</title><style>
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif; color: #0f172a; }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #047857; padding-bottom: 6px; margin-bottom: 8px; }
h1 { margin: 0; font-size: 16px; }
.meta { color: #475569; font-size: 9px; text-align: right; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { background: #ecfdf5; color: #065f46; text-align: left; font-weight: 700; }
th, td { border: 1px solid #e2e8f0; padding: 3px 4px; vertical-align: top; word-break: break-word; }
tr { break-inside: avoid; }
tbody tr:nth-child(even) td { background: #f8fafc; }
.num { text-align: right; white-space: nowrap; }
.empty { text-align: center; color: #64748b; padding: 12px; }
footer { margin-top: 6px; color: #64748b; }
</style></head><body>
<header><div><h1>${html(table.title)}</h1><div>${html(table.business)} · ${html(table.location)}</div></div>
<div class="meta">CloudMyHotel<br>Generated ${html(formatDateTime(table.generatedAt))}</div></header>
<table><thead><tr>${cells(table.header, 'th')}</tr></thead><tbody>${body}</tbody></table>
<footer>${table.rows.length} ${table.rows.length === 1 ? 'record' : 'records'}</footer>
</body></html>`;
}

// Puts the report in a hidden frame and opens the print dialog for it.
export function printReport(table: DataExportTable): void {
  document.getElementById(PRINT_FRAME_ID)?.remove();
  const frame = document.createElement('iframe');
  frame.id = PRINT_FRAME_ID;
  frame.title = `${table.title} report`;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  frame.srcdoc = reportHtml(table);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  document.body.append(frame);
}
