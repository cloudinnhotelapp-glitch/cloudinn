// Unit tests for the CSV reader and writer used by data import and export.
import { describe, expect, it } from 'vitest';
import { csvCell, parseCsv, toCsv, undoFormulaGuard } from './csv.js';

describe('CSV reading and writing', () => {
  // Proves quoted cells keep commas, quotes, and line breaks, and a byte-order mark and blank lines are ignored.
  it('reads quoted fields, CRLF lines, and a byte-order mark', () => {
    const text = '\uFEFFName,Address,Phone\r\n"Sharma, Priya","12 ""MG"" Road\nFloor 2",+91 98765 43210\r\n\r\nRavi,,\n';
    expect(parseCsv(text)).toEqual([
      ['Name', 'Address', 'Phone'],
      ['Sharma, Priya', '12 "MG" Road\nFloor 2', '+91 98765 43210'],
      ['Ravi', '', ''],
    ]);
  });

  // Proves files saved with semicolons or tabs between fields are read too.
  it('reads semicolon- and tab-separated files', () => {
    expect(parseCsv('Name;City\nPriya;Pune')).toEqual([
      ['Name', 'City'],
      ['Priya', 'Pune'],
    ]);
    expect(parseCsv('Name\tCity\nPriya\tPune')).toEqual([
      ['Name', 'City'],
      ['Priya', 'Pune'],
    ]);
  });

  // Proves formulas are defused on export while numbers and phone numbers stay as they are, and the import undoes it.
  it('defuses spreadsheet formulas but keeps phone numbers and negative numbers', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('+91 98765 43210')).toBe('+91 98765 43210');
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell(null)).toBe('');
    expect(undoFormulaGuard("'=1+1")).toBe('=1+1');
    expect(undoFormulaGuard("O'Brien")).toBe("O'Brien");
  });

  // Proves an exported file reads back to the same values.
  it('round-trips through toCsv and parseCsv', () => {
    const header = ['Full name', 'Notes'];
    const rows = [
      ['Anna "Annie" Lee', 'Line one\nline two'],
      ['José, Jr.', ''],
    ];
    expect(parseCsv(toCsv(header, rows))).toEqual([header, ...rows]);
  });
});
