// Writing and reading Excel workbooks (.xlsx) for data export and import (owner request 2026-11-19: Excel, PDF, and
// Import buttons; no extra library). Writing makes one sheet with a bold header row, a frozen header, column widths
// that fit the text, and numbers stored as numbers in the columns that hold amounts or counts; every other value is
// text, so phone numbers, IDs, and booking numbers keep their exact form, and nothing can run as a formula. Reading takes
// the first sheet of a workbook saved by Excel, Google Sheets, or LibreOffice: shared and inline text, numbers, and
// true/false, cell by cell in their real columns (empty cells stay empty).
import { unzip, zipStore } from './zip.js';

// Escapes text for XML (and drops characters XML cannot hold).
function xml(text: string): string {
  // Characters XML 1.0 allows: tab, line feed, carriage return, and everything from space up, except U+FFFE and U+FFFF.
  const allowed = (code: number) => code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000;
  return [...text]
    .filter((char) => allowed(char.codePointAt(0)!))
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Column letters for a zero-based index (0 → A, 26 → AA).
function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

// Zero-based column index of a cell reference such as "C7".
function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/.exec(reference)?.[0] ?? 'A';
  return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

// Builds a one-sheet workbook. "numeric" lists the columns whose plain-number values are stored as numbers.
export function toXlsx(sheetName: string, header: readonly string[], rows: readonly (readonly string[])[], numeric: ReadonlySet<number>): Buffer {
  const widths = header.map((title, i) => Math.min(60, Math.max(title.length, ...rows.map((row) => (row[i] ?? '').length)) + 2));
  const cell = (value: string, row: number, column: number, style: number) => {
    const ref = `${columnName(column)}${row}`;
    if (value === '') return '';
    if (row > 1 && numeric.has(column) && /^-?\d{1,15}(\.\d+)?$/.test(value)) return `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const sheetRows = [header, ...rows]
    .map((values, r) => `<row r="${r + 1}">${values.map((value, c) => cell(value, r + 1, c, r === 0 ? 1 : 0)).join('')}</row>`)
    .join('');
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${sheetRows}</sheetData></worksheet>`;
  return packWorkbook(sheetName, sheet);
}

// Packs one worksheet (its XML) into a workbook with the shared styles: 0 plain, 1 bold on a green fill (headers), 2 bold.
function packWorkbook(sheetName: string, sheet: string): Buffer {
  const name = xml(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const parts: [string, string][] = [
    [
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      'xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    ],
    [
      'xl/styles.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F5EE"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>',
    ],
    ['xl/worksheets/sheet1.xml', sheet],
  ];
  return zipStore(parts.map(([file, text]) => ({ name: file, data: Buffer.from(text, 'utf8') })));
}

// One row of a report sheet: its cells, its style (0 plain, 1 header, 2 bold), and the columns whose plain-number
// values are stored as numbers.
export interface XlsxRow {
  cells: readonly string[];
  style?: 0 | 1 | 2;
  numeric?: ReadonlySet<number>;
}

// Builds a one-sheet workbook from free-form rows (owner request 2026-12-12: Excel download of the detailed reports,
// where one sheet holds the title, key figures, and several tables one under another). Text stays text, so nothing can
// run as a formula.
export function toXlsxRows(sheetName: string, rows: readonly XlsxRow[]): Buffer {
  const columns = Math.max(1, ...rows.map((row) => row.cells.length));
  const widths = Array.from({ length: columns }, (_, i) => Math.min(50, Math.max(8, ...rows.filter((row) => row.cells.length > 1).map((row) => (row.cells[i] ?? '').length)) + 2));
  const sheetRows = rows
    .map((row, r) => {
      const cells = row.cells
        .map((value, c) => {
          if (value === '') return '';
          const ref = `${columnName(c)}${r + 1}`;
          const style = row.style ? ` s="${row.style}"` : '';
          if (row.numeric?.has(c) && /^-?\d{1,15}(\.\d+)?$/.test(value)) return `<c r="${ref}"${style}><v>${value}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${sheetRows}</sheetData></worksheet>`;
  return packWorkbook(sheetName, sheet);
}

// Undoes XML escaping.
function unxml(text: string): string {
  return text.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower === 'amp') return '&';
    return String.fromCodePoint(lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10));
  });
}

// The text of every <t> element inside an XML fragment (rich text runs are joined).
function textOf(fragment: string): string {
  return [...fragment.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unxml(m[1]!)).join('');
}

// Reads the first sheet of a workbook into rows of text cells. Throws when the file is not a readable workbook.
export function readXlsx(file: Buffer): string[][] {
  const parts = unzip(file);
  const text = (name: string) => parts.get(name)?.toString('utf8');
  const workbook = text('xl/workbook.xml');
  if (!workbook) throw new Error('Not an Excel workbook.');
  // The first sheet's file, through the workbook's relationships.
  const firstId = /<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  const rels = text('xl/_rels/workbook.xml.rels') ?? '';
  const target = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${firstId}"`));
  const targetPath = target ? /Target="([^"]+)"/.exec(target)?.[1] : undefined;
  const sheetPath = targetPath ? (targetPath.startsWith('/') ? targetPath.slice(1) : `xl/${targetPath}`) : 'xl/worksheets/sheet1.xml';
  const sheet = text(sheetPath) ?? text('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('The workbook has no sheet.');
  const shared = [...(text('xl/sharedStrings.xml') ?? '').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => textOf(m[1]!));

  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const rowNumber = Number(/\br="(\d+)"/.exec(rowMatch[1] ?? '')?.[1] ?? rows.length + 1);
    const cells: string[] = [];
    let next = 0;
    for (const cellMatch of (rowMatch[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attributes = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const reference = /\br="([A-Z]+\d+)"/.exec(attributes)?.[1];
      const column = reference ? columnIndex(reference) : next;
      next = column + 1;
      const type = /\bt="(\w+)"/.exec(attributes)?.[1];
      const raw = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
      let value = '';
      if (type === 's') value = shared[Number(raw)] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
      else if (raw !== undefined) value = unxml(raw);
      while (cells.length < column) cells.push('');
      cells[column] = value;
    }
    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = cells;
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}
