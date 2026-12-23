// Export and Import buttons shown on the Guests list and the Rooms list for Admins and Managers ("data.transfer";
// owner requests 2026-11-19 "add export and import data option, and I can import old data" and "no need separate menu,
// export and import on list pages itself"). Export downloads every guest of the business or every room of the active
// location as a CSV file (opens in Excel and Google Sheets). Import opens a popup: download a template, or choose a file
// from the old system; the file is checked first (nothing saved), showing which columns were recognised, how many rows
// are new, which are already in CloudMyHotel (skipped, never overwritten), and which have mistakes (by line number); then
// "Import N" adds the new rows. Every rule is enforced by the API.
// Also on the Walk-in Check-ins list (export every check-in; import past stays from the old system as history) and the
// Check-out list (export the guests in house; export only) (owner request 2026-11-19 "use export import option for
// checkin checkout list", owner choice "Past stays (history only)").
// Buttons (owner screenshot 2026-11-19 "use as like this"): a green "Excel" button (downloads an .xlsx workbook), a red
// "PDF" button (prints the list as a report; the browser's dialog saves it as PDF), and a dark navy "Import" button. Import
// reads Excel workbooks (.xlsx) as well as CSV files.
// Also on the Staff Attendance Report and Staff Salary Report (owner request 2026-12-13 "remove print and add export and
// import option on both salary report and attendance report"): Excel downloads the chosen month, and Import adds past
// attendance days or salary settings; these two have no PDF button (the reports' Print button was removed).
'use client';

import { useId, useRef, useState } from 'react';
import { DATA_IMPORT_MAX_BYTES, DATA_IMPORT_MAX_ROWS, DATA_IMPORT_MAX_STAY_ROWS, STAFF_TRANSFER_KINDS, type DataExportTable, type DataImportProblem, type DataImportResult, type TransferKind } from '@hms/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { Alert } from '@/components/ui/states';
import { apiBlob, apiGet, apiUpload, errorMessages } from '@/lib/api-client';
import { printReport } from './print-report';

// Looks of the three buttons (owner screenshot): green Excel, red PDF, dark navy Import (#0f172a, white text; owner request 2026-11-20).
// The same height as the search and filter boxes beside them (owner request 2026-12-01 "site wide fix size matches to other
// boxes"): the boxes' vertical padding and a 20px line.
const BUTTON = 'ui-transfer-btn inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm leading-5 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const EXCEL = `${BUTTON} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300`;
const PDF = `${BUTTON} border-red-200 bg-red-50 text-red-600 hover:bg-red-100 dark:border-red-900 dark:bg-red-950 dark:text-red-300`;
const IMPORT = `${BUTTON} border-[#0f172a] bg-[#0f172a] font-semibold text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600`;

// Words for each kind of data.
const WORDS: Record<TransferKind, { noun: string; nouns: string; examples: string }> = {
  guests: { noun: 'guest', nouns: 'guests', examples: '“Guest Name”, “Mobile No.”, or “DOB”' },
  rooms: { noun: 'room', nouns: 'rooms', examples: '“Room No”, “Category”, or “Tariff”' },
  stays: {
    noun: 'past stay',
    nouns: 'past stays',
    examples: '“Guest Name”, “Room No”, “Arrival”, “Departure”, “Tariff”, or “Bill Amount”',
  },
  'in-house': { noun: 'guest in house', nouns: 'guests in house', examples: '“Guest Name”, “Mobile No.”, “Room No”, “Arrival”, “Departure”, or “Tariff”' },
  reservations: { noun: 'booking', nouns: 'bookings', examples: '“Guest Name”, “Mobile No.”, “Room No”, “Arrival”, “Departure”, or “Tariff”' },
  attendance: { noun: 'attendance day', nouns: 'attendance days', examples: '“Employee ID”, “Name”, “Date”, “In Time”, “Out Time”, or “Status” (Present or Leave)' },
  salary: { noun: 'salary', nouns: 'salaries', examples: '“Employee ID”, “Name”, “Salary type”, “Basic Salary”, “Working Days”, or “PF %”' },
};

// True for the staff reports, whose files come from /staff-transfer.
const isStaffKind = (kind: TransferKind) => (STAFF_TRANSFER_KINDS as readonly string[]).includes(kind);

// Most problem rows listed on screen (the rest are counted).
const SHOWN_PROBLEMS = 50;

// Saves a downloaded file under the given name.
function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// "1 guest" / "3 guests".
const count = (n: number, noun: string, nouns: string) => `${n} ${n === 1 ? noun : nouns}`;

// The Export and Import buttons, and the import popup.
// "month" (YYYY-MM) is the month a staff report exports.
export function DataTransferButtons({ kind, onImported, exportOnly = false, month }: { kind: TransferKind; onImported?: () => void; exportOnly?: boolean; month?: string }) {
  const notify = useNotify();
  const staff = isStaffKind(kind);
  const base = staff ? `/staff-transfer/${kind}` : `/data-transfer/${kind}`;
  const { noun, nouns, examples } = WORDS[kind];
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'excel' | 'pdf' | 'template' | 'check' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<DataImportResult | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  // Downloads the Excel export or the CSV template.
  async function download(what: 'excel' | 'template') {
    setBusy(what);
    try {
      if (what === 'excel' && staff) save(await apiBlob(`${base}/export?month=${month ?? ''}`), `cloudmyhotel-${kind}-${month}.xlsx`);
      else if (what === 'excel') save(await apiBlob(`${base}/export?format=xlsx`), `cloudmyhotel-${kind}-${new Date().toISOString().slice(0, 10)}.xlsx`);
      else save(await apiBlob(`${base}/template`), `cloudmyhotel-${kind}-template.csv`);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setBusy(null);
    }
  }

  // Prints the list as a report (the print dialog saves it as PDF).
  async function pdf() {
    setBusy('pdf');
    try {
      printReport(await apiGet<DataExportTable>(`${base}/report`));
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setBusy(null);
    }
  }

  // Sends the file to be checked (dryRun) or imported.
  function send(chosen: File, dryRun: boolean): Promise<DataImportResult> {
    const form = new FormData();
    form.append('file', chosen);
    return apiUpload<DataImportResult>(`${base}/import?dryRun=${dryRun}`, form);
  }

  // Checks a chosen file straight away.
  async function choose(chosen: File | undefined) {
    setCheck(null);
    setErrors([]);
    setFile(chosen ?? null);
    if (!chosen) return;
    if (chosen.size > DATA_IMPORT_MAX_BYTES) {
      setErrors([`The file is larger than ${DATA_IMPORT_MAX_BYTES / (1024 * 1024)} MB. Split it into smaller files.`]);
      return;
    }
    setBusy('check');
    try {
      setCheck(await send(chosen, true));
    } catch (error) {
      setErrors(errorMessages(error));
    } finally {
      setBusy(null);
    }
  }

  // Imports the checked file, reports what happened, and refreshes the list (errors stay in the popup).
  async function importFile() {
    if (!file) return;
    const result = await send(file, false);
    const parts = [`${count(result.created, noun, nouns)} added`];
    if (result.newFloors.length > 0) parts.push(`new floors: ${result.newFloors.join(', ')}`);
    if (result.newRoomTypes.length > 0) parts.push(`new room types: ${result.newRoomTypes.join(', ')}`);
    if (result.newGuests > 0) parts.push(`${count(result.newGuests, 'new guest', 'new guests')}`);
    if (result.skipped.length > 0) parts.push(`${count(result.skipped.length, 'row', 'rows')} already in CloudMyHotel skipped`);
    if (result.failed.length > 0) parts.push(`${count(result.failed.length, 'row', 'rows')} with mistakes not imported`);
    notify(`Import finished: ${parts.join('; ')}.`);
    onImported?.();
  }

  // Closes the popup and forgets the chosen file.
  function close() {
    setOpen(false);
    setFile(null);
    setCheck(null);
    setErrors([]);
    if (input.current) input.current.value = '';
  }

  return (
    <>
      <button type="button" className={EXCEL} onClick={() => void download('excel')} disabled={busy !== null} aria-busy={busy === 'excel'}>
        <Icon name={busy === 'excel' ? 'spinner' : 'excel'} className={`h-5 w-5${busy === 'excel' ? ' animate-spin' : ''}`} />
        Excel
      </button>
      {!staff && (
        <button type="button" className={PDF} onClick={() => void pdf()} disabled={busy !== null} aria-busy={busy === 'pdf'}>
          <Icon name={busy === 'pdf' ? 'spinner' : 'pdf'} className={`h-5 w-5${busy === 'pdf' ? ' animate-spin' : ''}`} />
          PDF
        </button>
      )}
      {!exportOnly && (
        <button type="button" className={IMPORT} onClick={() => setOpen(true)} disabled={busy !== null}>
          <Icon name="importFile" className="h-5 w-5" />
          Import
        </button>
      )}

      {!exportOnly && (
        <ConfirmDialog
          open={open}
          title={`Import ${nouns}`}
          icon="upload"
          size="xl"
          confirmLabel={check && check.created > 0 ? `Import ${count(check.created, noun, nouns)}` : `Import ${nouns}`}
          confirmDisabled={!check || check.created === 0 || busy !== null}
          onConfirm={importFile}
          onClose={close}
        >
          <div className="flex flex-col gap-3 text-left" data-testid={`${kind}-import`}>
            <div className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-700">
              <label htmlFor={inputId} className="m-0 block text-sm font-bold text-slate-800 dark:text-slate-100">
                Excel or CSV file
              </label>
              <p className="m-0 mt-1 text-xs text-slate-500 dark:text-slate-400">
                Use the template, or a file from your old system: columns such as {examples} are recognised. Up to {kind === 'stays' || kind === 'reservations' || kind === 'in-house' ? DATA_IMPORT_MAX_STAY_ROWS : DATA_IMPORT_MAX_ROWS} rows. Excel workbooks (.xlsx) and CSV files are accepted.{' '}
                <button type="button" className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-emerald-700 underline dark:text-emerald-300" onClick={() => void download('template')}>
                  Download template
                </button>
              </p>
              <input
                ref={input}
                id={inputId}
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={busy === 'check'}
                onChange={(event) => void choose(event.target.files?.[0])}
                className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100 dark:text-slate-300 dark:file:bg-emerald-950 dark:file:text-emerald-300"
              />
              {busy === 'check' && <p className="m-0 mt-3 text-sm text-slate-500">Checking the file…</p>}
            </div>
            {errors.length > 0 && (
              <Alert tone="error" title="The file cannot be imported">
                <ul className="m-0 list-disc pl-5">
                  {errors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {check && <Summary result={check} noun={noun} nouns={nouns} staff={staff} />}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}

// What the check found: recognised and ignored columns, and the new, skipped, and failed rows.
// Staff reports call the left-out rows "Skipped": besides days or salaries already in CloudMyHotel, they include absent days.
function Summary({ result, noun, nouns, staff }: { result: DataImportResult; noun: string; nouns: string; staff: boolean }) {
  return (
    <div className="flex flex-col gap-3" data-testid="import-check">
      <dl className="m-0 grid grid-cols-3 gap-2 text-center">
        <Figure label={`New ${nouns}`} value={result.created} tone="text-emerald-700 dark:text-emerald-300" />
        <Figure label={staff ? 'Skipped' : 'Already in CloudMyHotel'} value={result.skipped.length} tone="text-slate-700 dark:text-slate-200" />
        <Figure label="With mistakes" value={result.failed.length} tone="text-red-600 dark:text-red-300" />
      </dl>
      <p className="m-0 text-sm text-slate-600 dark:text-slate-300">
        {count(result.total, 'row', 'rows')} in the file. Columns used: {result.matched.map((m) => (m.column === m.header ? m.header : `${m.column} → ${m.header}`)).join(', ')}.
        {result.ignored.length > 0 && ` Ignored columns: ${result.ignored.join(', ')}.`}
      </p>
      {result.newGuests > 0 && <Alert tone="info">{`${count(result.newGuests, 'guest is', 'guests are')} not in CloudMyHotel yet and will be added.`}</Alert>}
      {(result.newFloors.length > 0 || result.newRoomTypes.length > 0) && (
        <Alert tone="info">
          {result.newFloors.length > 0 && `New floors will be added: ${result.newFloors.join(', ')}. `}
          {result.newRoomTypes.length > 0 && `New room types will be added: ${result.newRoomTypes.join(', ')}.`}
        </Alert>
      )}
      <Problems title="Rows with mistakes (not imported)" problems={result.failed} tone="error" />
      <Problems title={staff ? 'Skipped (nothing in CloudMyHotel is changed)' : `Already in CloudMyHotel (skipped; the existing ${noun} is kept)`} problems={result.skipped} tone="warning" />
    </div>
  );
}

// One figure of the check.
function Figure({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
      <dd className={`m-0 text-2xl font-extrabold ${tone}`}>{value}</dd>
      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</dt>
    </div>
  );
}

// A list of rows with their line numbers and messages.
function Problems({ title, problems, tone }: { title: string; problems: DataImportProblem[]; tone: 'error' | 'warning' }) {
  if (problems.length === 0) return null;
  return (
    <Alert tone={tone} title={`${title}: ${problems.length}`}>
      <ul className="m-0 max-h-48 list-none overflow-y-auto p-0">
        {problems.slice(0, SHOWN_PROBLEMS).map((problem) => (
          <li key={problem.row}>
            <span className="font-semibold">Line {problem.row}:</span> {problem.messages.map((message) => (/[.!?]$/.test(message) ? message : `${message}.`)).join(' ')}
          </li>
        ))}
        {problems.length > SHOWN_PROBLEMS && <li>…and {problems.length - SHOWN_PROBLEMS} more.</li>}
      </ul>
    </Alert>
  );
}
