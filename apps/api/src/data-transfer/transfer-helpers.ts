// Shared helpers of data import and export: who is asking, uploaded and downloaded files, reading a CSV file into
// rows matched to CloudMyHotel fields, the result shape, guest matching keys, and readers for dates, numbers, and amounts.
import { BadRequestException } from '@nestjs/common';
import {
  DATA_IMPORT_MAX_ROWS,
  DATA_IMPORT_MAX_STAY_ROWS,
  GUEST_DOCUMENT_TYPE_LABELS,
  dataColumns,
  headerKey,
  type DataColumn,
  type DataImportResult,
  type TransferKind,
  type GuestDocumentType,
} from '@hms/shared';
import { MONEY_PATTERN } from '../common/http/validation.js';
import type { PropertyScope } from '../common/tenancy/property-scope.js';
import { parseCsv, undoFormulaGuard } from './csv.js';
import { readXlsx } from './xlsx.js';

// Who is asking: business, active location, and whether they may read and write restricted guest notes.
export interface TransferAccess extends PropertyScope {
  canSeeNotes: boolean;
}

// A CSV file ready to send.
export interface CsvFile {
  fileName: string;
  content: string;
}

// The parts of an uploaded file the import needs.
export interface ImportFile {
  originalname: string;
  buffer: Buffer;
}

// Words an old file may use for each ID document kind (compared without spaces or punctuation).
export const ID_TYPE_WORDS: Record<string, GuestDocumentType> = {
  passport: 'PASSPORT',
  nationalid: 'NATIONAL_ID',
  aadhaar: 'AADHAAR',
  aadhar: 'AADHAAR',
  adhar: 'AADHAAR',
  adhaar: 'AADHAAR',
  aadhaarcard: 'AADHAAR',
  aadharcard: 'AADHAAR',
  adharcard: 'AADHAAR',
  uid: 'AADHAAR',
  uidai: 'AADHAAR',
  voterid: 'NATIONAL_ID',
  pan: 'NATIONAL_ID',
  pancard: 'NATIONAL_ID',
  idcard: 'NATIONAL_ID',
  drivinglicence: 'DRIVING_LICENSE',
  drivinglicense: 'DRIVING_LICENSE',
  dl: 'DRIVING_LICENSE',
  visa: 'VISA',
};

// Today's date as YYYY-MM-DD (for file names).
export const today = () => new Date().toISOString().slice(0, 10);

// A read file: its name, which column fills which field, the ignored columns, and the data rows by line number.
export interface Sheet {
  fileName: string;
  total: number;
  matched: DataImportResult['matched'];
  ignored: string[];
  rows: { line: number; values: Record<string, string> }[];
}

// The columns a role sees and may fill: guest notes only for roles that may read restricted notes.
export function visibleColumns(kind: TransferKind, access: TransferAccess): readonly DataColumn[] {
  return dataColumns(kind).filter((column) => kind !== 'guests' || column.field !== 'notes' || access.canSeeNotes);
}

// Reads an uploaded file into rows of cells: an Excel workbook (.xlsx, its first sheet) or a CSV text file. Old Excel
// files (.xls) and other formats are refused with a clear message.
function readTable(file: ImportFile): string[][] {
  const isZip = file.buffer.subarray(0, 2).toString('latin1') === 'PK';
  if (/\.xlsx$/i.test(file.originalname) || (isZip && !/\.(csv|txt)$/i.test(file.originalname))) {
    try {
      return readXlsx(file.buffer);
    } catch {
      throw new BadRequestException(['The Excel file could not be read. Save it again as an Excel workbook (.xlsx) or as CSV, and try again.']);
    }
  }
  if (/\.xls$/i.test(file.originalname)) throw new BadRequestException(['Old Excel files (.xls) cannot be read. In Excel, use File → Save As → Excel Workbook (.xlsx) or CSV.']);
  if (!/\.(csv|txt)$/i.test(file.originalname)) throw new BadRequestException(['The file must be an Excel workbook (.xlsx) or a CSV file (.csv).']);
  if (file.buffer.subarray(0, 8).includes(0)) throw new BadRequestException(['The file is not a text CSV file. In Excel, use File → Save As → CSV.']);
  return parseCsv(file.buffer.toString('utf8'));
}

// Reads the uploaded file: checks it has a header row, matches the columns, and collects the data rows.
export function readSheet(kind: TransferKind, access: TransferAccess, file: ImportFile | undefined): Sheet {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) throw new BadRequestException(['Choose a CSV or Excel file to import.']);
  const table = readTable(file);
  if (table.length < 2) throw new BadRequestException(['The file has no data rows below its header row.']);
  const maxRows = kind === 'stays' || kind === 'reservations' || kind === 'in-house' ? DATA_IMPORT_MAX_STAY_ROWS : DATA_IMPORT_MAX_ROWS;
  if (table.length - 1 > maxRows) throw new BadRequestException([`The file has ${table.length - 1} rows; import at most ${maxRows} at a time.`]);

  const columns = visibleColumns(kind, access);
  const header = table[0]!.map((cell) => cell.trim());
  const fieldAt = new Map<number, string>();
  const matched: Sheet['matched'] = [];
  const ignored: string[] = [];
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    const column = columns.find((c) => headerKey(c.header) === key || c.aliases.some((alias) => headerKey(alias) === key));
    if (!column || [...fieldAt.values()].includes(column.field)) {
      if (cell) ignored.push(cell);
      return;
    }
    fieldAt.set(index, column.field);
    matched.push({ column: cell, field: column.field, header: column.header });
  });
  const missing = columns.filter((column) => column.required && !matched.some((m) => m.field === column.field));
  if (missing.length > 0) {
    throw new BadRequestException(
      missing.map(
        (column) =>
          `The file has no "${column.header}" column${
            column.aliases.length
              ? ` (also accepted: ${column.aliases
                  .slice(0, 4)
                  .map((a) => `"${a}"`)
                  .join(', ')})`
              : ''
          }.`,
      ),
    );
  }
  const rows = table.slice(1).map((cells, index) => {
    const values: Record<string, string> = {};
    for (const [position, field] of fieldAt) values[field] = undoFormulaGuard((cells[position] ?? '').trim());
    return { line: index + 2, values };
  });
  return {
    fileName: file.originalname.slice(0, 200),
    total: rows.length,
    matched,
    ignored,
    rows,
  };
}

// A result with nothing counted yet.
export function emptyResult(kind: TransferKind, dryRun: boolean, sheet: Sheet): DataImportResult {
  return {
    kind,
    dryRun,
    total: sheet.total,
    created: 0,
    skipped: [],
    failed: [],
    matched: sheet.matched,
    ignored: sheet.ignored,
    newFloors: [],
    newRoomTypes: [],
    newGuests: 0,
  };
}

// The counts kept in the audit entry of an import.
export function summary(result: DataImportResult, fileName: string) {
  return {
    fileName,
    rows: result.total,
    created: result.created,
    skipped: result.skipped.length,
    failed: result.failed.length,
  };
}

// Keys that identify a guest: the email, the ID document, and the name with the phone number (digits only).
export function guestKeys(guest: { fullName: string; phone?: string | null; email?: string | null; idDocumentType?: string | null; idDocumentNumber?: string | null }): string[] {
  const keys: string[] = [];
  if (guest.email) keys.push(`email:${guest.email.toLowerCase()}`);
  if (guest.idDocumentType && guest.idDocumentNumber) keys.push(`id:${guest.idDocumentType}:${guest.idDocumentNumber.toUpperCase()}`);
  const digits = guest.phone?.replace(/\D/g, '') ?? '';
  const name = guest.fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (digits) keys.push(`phone:${name}:${digits.slice(-10)}`);
  // A guest with only a name matches another guest with only that name (so importing the same file twice adds nothing).
  if (keys.length === 0) keys.push(`name:${name}`);
  return keys;
}

// Says which detail matched an existing guest.
export function duplicateReason(keys: string[], seen: Set<string>): string {
  const key = keys.find((k) => seen.has(k))!;
  return key.startsWith('email:') ? 'email' : key.startsWith('id:') ? 'ID document' : key.startsWith('phone:') ? 'name and phone' : 'name, with no phone, email, or ID';
}

// Turns an ID type label ("Driving licence", "National ID") into its kind.
export function labelToIdType(raw: string): GuestDocumentType | undefined {
  const key = headerKey(raw);
  return (Object.entries(GUEST_DOCUMENT_TYPE_LABELS) as [GuestDocumentType, string][]).find(([type, label]) => headerKey(label) === key || headerKey(type) === key)?.[0];
}

// Month names and their numbers ("jan" or "january" → 1).
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Reads a date written as YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or with a month name such as
// "10-Mar-2025" or "10 March 2025"; a time after the date ("10/03/2025 14:00") is ignored. Returns YYYY-MM-DD, or null
// when it is not a real calendar date.
export function normaliseDate(raw: string): string | null {
  // A date cell of an Excel file arrives as Excel's day number (45726 = 10 March 2025). Only five-digit numbers are read
  // this way (dates from 1927 to 2099), so a year such as "2025" is never taken for a day number.
  if (/^\d{5}(\.\d+)?$/.test(raw.trim())) {
    const serial = Math.floor(Number(raw.trim()));
    if (serial <= 73050) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
  }
  const value = raw.trim().replace(/[ T]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?\s*(Z|[+-]\d{2}:?\d{2})?$/i, '');
  let parts: [string, string, string] | null = null;
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (match) parts = [match[1]!, match[2]!, match[3]!];
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (match) parts = [match[3]!, match[2]!, match[1]!];
  match = /^(\d{1,2})[-/. ]([a-z]{3,9})[-/., ]+(\d{4})$/i.exec(value);
  if (match) {
    const month = MONTHS.indexOf(match[2]!.slice(0, 3).toLowerCase()) + 1;
    if (month > 0) parts = [match[3]!, String(month), match[1]!];
  }
  if (!parts) return null;
  const date = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? null : date;
}

// Replaces a field name at the start of a validation message with the column's header ("phone must ..." → "Phone must ...").
export function readable(message: string, columns: readonly DataColumn[]): string {
  const column = columns.find((c) => message.startsWith(`${c.field} `));
  return column ? `${column.header}${message.slice(column.field.length)}` : message;
}

// Reads a whole number within limits (or the default when empty); notes a problem otherwise.
export function wholeNumber(raw: string | undefined, fallback: number, min: number, max: number, label: string, messages: string[]): number {
  const value = (raw ?? '').trim();
  if (value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) messages.push(`${label} "${value}" must be a whole number from ${min} to ${max}.`);
  return number;
}

// Reads an amount, allowing a currency sign and thousands separators ("₹3,500" → "3500.00"); notes a problem otherwise.
export function money(raw: string | undefined, fallback: string | null, label: string, messages: string[]): string | null {
  const value = (raw ?? '')
    .trim()
    .replace(/^(₹|rs\.?|inr|\$|€|£)\s*/i, '')
    .replace(/,/g, '');
  if (value === '') {
    if (fallback === null) messages.push(`${label} is missing.`);
    return fallback;
  }
  if (!MONEY_PATTERN.test(value)) {
    messages.push(`${label} "${raw}" must be an amount such as 2500 or 2500.00.`);
    return fallback;
  }
  return Number(value).toFixed(2);
}

// An imported Aadhaar ID: kept as Aadhaar when the number is 12 digits (stored without spaces), otherwise (for example
// a masked "XXXX XXXX 9012" from an old system) kept as a National ID, so old rows are not refused for it.
export function fitAadhaar(input: { idDocumentType?: unknown; idDocumentNumber?: unknown }): void {
  if (input.idDocumentType !== 'AADHAAR' || typeof input.idDocumentNumber !== 'string') return;
  const digits = input.idDocumentNumber.replace(/[\s-]/g, '');
  if (/^\d{12}$/.test(digits)) input.idDocumentNumber = digits;
  else input.idDocumentType = 'NATIONAL_ID';
}
