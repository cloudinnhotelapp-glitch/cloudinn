// One detailed report on its own page (owner request 2026-12-12 "need separate report"): Revenue, Monthly GST Statement,
// Monthly Non-GST Statement, Guest Rate Report, or Payout Report. The API sends titled tables (/reports/detailed/:kind);
// this page shows the key figures and the tables, and can download them as an Excel workbook (owner request 2026-12-12
// "excel download") or a CSV file, or print them (Save as PDF).
'use client';

import { useState } from 'react';
import { DETAILED_REPORT_INFO, REPORT_MAX_DAYS, type DetailedReport, type DetailedReportKind, type ReportColumnKind, type ReportSection } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { addDays, formatDay, formatMoney, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiBlob, errorMessages } from '@/lib/api-client';
import { useNotify } from '@/components/ui/notifications';
import { useT } from '@/lib/i18n/language';
import { DetailedReportCharts } from './detailed-report-charts';

// A chosen range of hotel dates (both ends included).
interface Range {
  from: string;
  to: string;
}

const daysIn = (range: Range) => Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
const NUMERIC: ReadonlySet<ReportColumnKind> = new Set(['money', 'number', 'percent']);

// The quick ranges, worked out from today at the hotel.
function presets(today: string): { label: string; range: Range }[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  return [
    { label: 'This month', range: { from: monthStart, to: today } },
    { label: 'Last month', range: { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd } },
    { label: 'Last 7 days', range: { from: addDays(today, -6), to: today } },
    { label: 'Last 30 days', range: { from: addDays(today, -29), to: today } },
  ];
}

// "December 2026" for a month (YYYY-MM).
function monthName(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// The month before or after one (YYYY-MM).
function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(year, number - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

// A cell as shown on screen and in print.
function display(value: string, kind: ReportColumnKind, currency: string): string {
  if (value === '') return '';
  if (kind === 'money') return formatMoney(value, currency);
  if (kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDay(value) : value;
  if (kind === 'percent') return /^-?\d/.test(value) ? `${Number(value)}%` : value;
  return value;
}

// The period line under the title.
function periodText(report: DetailedReport): string {
  return report.month ? monthName(report.month) : `${formatDay(report.from)} – ${formatDay(report.to)}`;
}

// Saves every table of the report as one CSV file (amounts as plain numbers, for spreadsheets).
function downloadCsv(report: DetailedReport) {
  const quote = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const lines: string[] = [quote(`${report.title} – ${report.location.name}`), quote(periodText(report))];
  if (report.location.taxNumber) lines.push(quote(`GSTIN: ${report.location.taxNumber}`));
  for (const section of report.sections) {
    lines.push('', quote(section.title), section.columns.map((c) => quote(c.kind === 'money' ? `${c.label} (${report.location.currencyCode})` : c.label)).join(','));
    for (const row of section.rows) lines.push(row.map(quote).join(','));
    if (section.totals) lines.push(section.totals.map(quote).join(','));
  }
  const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.kind}-${report.month ?? `${report.from}-to-${report.to}`}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// Escapes text for HTML.
const html = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Prints the report on landscape A4 pages from a hidden frame (the browser's "Save as PDF" makes a PDF).
function printDetailed(report: DetailedReport, business: string) {
  const currency = report.location.currencyCode;
  const table = (section: ReportSection) => {
    const cells = (values: string[], tag: 'th' | 'td') => values.map((v, i) => `<${tag}${NUMERIC.has(section.columns[i]!.kind) ? ' class="num"' : ''}>${html(tag === 'td' ? display(v, section.columns[i]!.kind, currency) : v)}</${tag}>`).join('');
    const body = section.rows.length ? section.rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('') : `<tr><td colspan="${section.columns.length}" class="empty">${html(section.empty)}</td></tr>`;
    const totals = section.totals ? `<tfoot><tr>${cells(section.totals, 'td')}</tr></tfoot>` : '';
    return `<h2>${html(section.title)}</h2><table><thead><tr>${cells(section.columns.map((c) => c.label), 'th')}</tr></thead><tbody>${body}</tbody>${totals}</table>`;
  };
  const summary = report.summary.map((s) => `<div class="stat"><span>${html(s.label)}</span><b>${html(display(s.value, s.kind, currency))}</b></div>`).join('');
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>${html(`${report.title} – ${report.location.name}`)}</title><style>
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif; color: #0f172a; }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #047857; padding-bottom: 6px; margin-bottom: 8px; }
h1 { margin: 0; font-size: 16px; } h2 { font-size: 11px; margin: 12px 0 4px; }
.meta { color: #475569; text-align: right; }
.stats { display: flex; flex-wrap: wrap; gap: 6px; } .stat { border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; } .stat span { display: block; color: #64748b; } .stat b { font-size: 12px; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; }
th { background: #ecfdf5; color: #065f46; text-align: left; } tfoot td { font-weight: 700; background: #f1f5f9; }
th, td { border: 1px solid #e2e8f0; padding: 3px 4px; vertical-align: top; word-break: break-word; } tr { break-inside: avoid; }
.num { text-align: right; white-space: nowrap; } .empty { text-align: center; color: #64748b; padding: 10px; } .notes { margin-top: 8px; color: #64748b; }
</style></head><body>
<header><div><h1>${html(report.title)}</h1><div>${html(business)} · ${html(report.location.name)}${report.location.taxNumber ? ` · GSTIN ${html(report.location.taxNumber)}` : ''}</div><div>${html(periodText(report))}</div></div>
<div class="meta">CloudMyHotel<br>Printed ${html(new Date().toLocaleString('en-IN'))}</div></header>
<div class="stats">${summary}</div>${report.sections.map(table).join('')}
<div class="notes">${report.notes.map(html).join('<br>')}</div></body></html>`;
  const id = 'detailed-report-print-frame';
  document.getElementById(id)?.remove();
  const frame = document.createElement('iframe');
  frame.id = id;
  frame.title = `${report.title} print`;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  frame.srcdoc = page;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  document.body.append(frame);
}

// One table of the report, with its totals row.
function SectionTable({ section, currency }: { section: ReportSection; currency: string }) {
  return (
    <section aria-label={section.title} className="ui-card flex min-w-0 flex-col gap-3 p-4">
      <h2 className="text-base font-bold text-slate-900 dark:text-white">{section.title}</h2>
      {section.rows.length === 0 ? (
        <p className="text-sm text-slate-500">{section.empty}</p>
      ) : (
        <div className="ui-table-wrap max-h-[32rem] overflow-auto">
          <table className="ui-table">
            <thead className="sticky top-0">
              <tr>
                {section.columns.map((column) => (
                  <th key={column.label} scope="col" className={NUMERIC.has(column.kind) ? 'whitespace-nowrap text-right' : 'whitespace-nowrap'}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((value, i) => {
                    const kind = section.columns[i]!.kind;
                    return (
                      <td key={i} className={NUMERIC.has(kind) ? 'whitespace-nowrap text-right tabular-nums' : kind === 'date' ? 'whitespace-nowrap' : ''}>
                        {display(value, kind, currency)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {section.totals && (
              <tfoot>
                <tr className="bg-slate-50 font-bold dark:bg-slate-800/60">
                  {section.totals.map((value, i) => {
                    const kind = section.columns[i]!.kind;
                    return (
                      <td key={i} className={NUMERIC.has(kind) ? 'whitespace-nowrap text-right tabular-nums' : 'whitespace-nowrap'}>
                        {i === 0 ? value : display(value, kind, currency)}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}

// Renders the page of one detailed report.
export function DetailedReportView({ kind }: { kind: DetailedReportKind }) {
  const { info, can } = useBusinessSession();
  const t = useT();
  const notify = useNotify();
  const [downloading, setDownloading] = useState(false);
  const meta = DETAILED_REPORT_INFO[kind];
  const allowed = can('reports.view') && (kind !== 'payouts' || can('payouts.manage'));
  const [range, setRange] = useState<Range | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState('');
  const query = meta.period === 'month' ? (month ? { month } : undefined) : range ? { from: range.from, to: range.to } : undefined;
  const report = useApiQuery<DetailedReport>(info && allowed ? `/reports/detailed/${kind}` : null, query);
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  const today = hotelToday(timezone);
  const data = report.data;
  const shownRange: Range = range ?? (data ? { from: data.from, to: data.to } : { from: `${today.slice(0, 7)}-01`, to: today });
  const shownMonth = month ?? data?.month ?? today.slice(0, 7);

  if (!allowed) return <EmptyState message="You do not have access to this report." />;

  // Applies a new range when it is valid; otherwise explains why not.
  function choose(next: Range) {
    if (!next.from || !next.to) return;
    if (next.from > next.to) return setRangeError('The first day must not be after the last day.');
    if (daysIn(next) > REPORT_MAX_DAYS) return setRangeError(`A report can cover at most ${REPORT_MAX_DAYS} days.`);
    setRangeError('');
    setRange(next);
  }

  // Downloads the report shown as an Excel workbook, made by the API.
  async function downloadExcel(report: DetailedReport) {
    setDownloading(true);
    try {
      const params = new URLSearchParams(report.month ? { month: report.month } : { from: report.from, to: report.to });
      const blob = await apiBlob(`/reports/detailed/${kind}/excel?${params}`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${report.month ?? `${report.from}-to-${report.to}`}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      notify(errorMessages(error)[0] ?? 'The Excel file could not be downloaded.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  const currency = data?.location.currencyCode ?? 'INR';
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="ui-page-title">{t(meta.title)}</h1>
          <p className="ui-page-subtitle">
            {data ? `${data.location.name}${data.location.taxNumber ? ` · GSTIN ${data.location.taxNumber}` : ''} · ${periodText(data)}` : meta.description}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          {meta.period === 'month' ? (
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" aria-label="Previous month" onClick={() => setMonth(shiftMonth(shownMonth, -1))}>
                <Icon name="chevronLeft" className="h-4 w-4" />
              </Button>
              <label htmlFor="report-month" className="sr-only">
                Month
              </label>
              <input id="report-month" type="month" className={`${compactInputClass} w-auto`} value={shownMonth} max={today.slice(0, 7)} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} />
              <Button variant="secondary" size="sm" aria-label="Next month" disabled={shownMonth >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(shownMonth, 1))}>
                <Icon name="chevronRight" className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-2">
                {presets(today).map((preset) => (
                  <button key={preset.label} type="button" className="ui-filter-pill" aria-pressed={preset.range.from === shownRange.from && preset.range.to === shownRange.to} onClick={() => choose(preset.range)}>
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <span className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <label htmlFor="report-from" className="text-xs font-semibold text-slate-500">
                    From
                  </label>
                  <input id="report-from" type="date" className={`${compactInputClass} min-w-0 sm:w-auto`} value={shownRange.from} max={shownRange.to} onChange={(e) => choose({ from: e.target.value, to: shownRange.to })} />
                </span>
                <span className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <label htmlFor="report-to" className="text-xs font-semibold text-slate-500">
                    To
                  </label>
                  <input id="report-to" type="date" className={`${compactInputClass} min-w-0 sm:w-auto`} value={shownRange.to} min={shownRange.from} onChange={(e) => choose({ from: shownRange.from, to: e.target.value })} />
                </span>
              </div>
            </>
          )}
          {data && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void downloadExcel(data)}
                disabled={downloading}
                aria-busy={downloading}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
              >
                <Icon name="excel" className="h-4 w-4" />
                Excel
              </button>
              <Button variant="secondary" size="sm" onClick={() => downloadCsv(data)}>
                <Icon name="download" className="mr-1 h-4 w-4" />
                Download CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => printDetailed(data, info?.business.name ?? '')}>
                <Icon name="pdf" className="mr-1 h-4 w-4" />
                Print / PDF
              </Button>
            </div>
          )}
        </div>
      </div>

      {rangeError && <Alert tone="error">{rangeError}</Alert>}

      {report.error ? (
        <ErrorState error={report.error} onRetry={report.reload} />
      ) : !data ? (
        <LoadingState label="Loading the report…" />
      ) : (
        <div className={`flex flex-col gap-5 transition-opacity ${report.loading ? 'opacity-60' : ''}`} aria-busy={report.loading}>
          <section aria-label="Key figures" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {data.summary.map((item) => (
              <div key={item.label} className="ui-card flex min-w-0 flex-col gap-1 p-4">
                <span className="truncate text-xs font-semibold text-slate-500">{item.label}</span>
                <span className="truncate text-xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white">{display(item.value, item.kind, currency)}</span>
              </div>
            ))}
          </section>
          <DetailedReportCharts report={data} today={today} />
          {data.sections.map((section) => (
            <SectionTable key={section.title} section={section} currency={currency} />
          ))}
          {data.notes.map((note) => (
            <p key={note} className="text-xs text-slate-500">
              {note}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
