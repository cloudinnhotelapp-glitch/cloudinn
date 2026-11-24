// Reading and writing CSV files for data import and export (no extra library). Reading follows RFC 4180 (quoted fields
// with commas, quotes, and line breaks), skips a UTF-8 byte-order mark, and also accepts files saved with semicolons or
// tabs between fields (as some spreadsheet programs do). Writing quotes where needed, starts with a byte-order mark so
// Excel shows non-English letters correctly, and defuses spreadsheet formulas: a cell starting with "=", "+", "-", "@",
// a tab, or a carriage return could run as a formula when the file is opened, so it gets a leading apostrophe, except
// for plain numbers and phone numbers such as "+91 98765 43210" or "-5".

// Parses CSV text into rows of cells (blank lines are dropped).
export function parseCsv(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delimiter = detectDelimiter(source);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index++;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell === '') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

// Picks the field separator from the first line: comma unless semicolons or tabs are clearly more common there.
function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.search(/\r|\n|$/));
  const count = (char: string) => firstLine.split(char).length - 1;
  const counts: [string, number][] = [
    [',', count(',')],
    [';', count(';')],
    ['\t', count('\t')],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ',';
}

// True when a value would be treated as a formula by a spreadsheet program and is not a plain number or phone number.
function isFormulaLike(value: string): boolean {
  if (!/^[=+\-@\t\r]/.test(value)) return false;
  return !/^[+-][0-9][0-9 ().-]*$/.test(value);
}

// Turns one value into a safe, quoted-when-needed CSV cell.
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (isFormulaLike(text)) text = `'${text}`;
  return /[",\r\n;]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

// Builds a CSV file (with a byte-order mark and Windows line endings, as Excel expects) from a header and rows.
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return `\uFEFF${[header, ...rows].map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// Removes the apostrophe the export adds in front of formula-like values, so an exported file imports unchanged.
export function undoFormulaGuard(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}
