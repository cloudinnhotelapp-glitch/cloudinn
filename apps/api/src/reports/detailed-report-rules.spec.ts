// Unit tests for the detailed report helpers (owner request 2026-12-12) and their Excel workbook.
import type { DetailedReport } from '@hms/shared';
import { readXlsx } from '../data-transfer/xlsx.js';
import { reportFileName, reportWorkbook } from './detailed-report-xlsx.js';
import { monthRange, nightsWithin, splitGst, toCents, fromCents } from './detailed-report-rules.js';

describe('detailed report rules', () => {
  it('splits GST into CGST and SGST that always add up', () => {
    expect(splitGst(114000)).toEqual({ cgst: 57000, sgst: 57000 });
    expect(splitGst(101)).toEqual({ cgst: 50, sgst: 51 });
    expect(splitGst(-101)).toEqual({ cgst: -50, sgst: -51 });
  });

  it('works out whole months, leap years included', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('counts nights inside a range and money in whole cents', () => {
    const d = (date: string) => new Date(`${date}T00:00:00Z`);
    expect(nightsWithin(d('2026-02-27'), d('2026-03-03'), d('2026-03-01'), d('2026-03-11'))).toBe(2);
    expect(nightsWithin(d('2026-03-20'), d('2026-03-22'), d('2026-03-01'), d('2026-03-11'))).toBe(0);
    expect(fromCents(toCents('0.10') + toCents('0.20'))).toBe('0.30');
  });

  it('writes the report as one Excel sheet with numbers stored as numbers and text kept as text', () => {
    const report: DetailedReport = {
      kind: 'payouts',
      title: 'Payout Report',
      location: { name: 'Main', currencyCode: 'INR', taxNumber: '32ABCDE1234F1Z5' },
      from: '2026-03-01',
      to: '2026-03-31',
      month: null,
      summary: [{ label: 'Total paid out', value: '1180.00', kind: 'money' }],
      sections: [{ title: 'Payouts', columns: [{ label: 'Paid to', kind: 'text' }, { label: 'Mobile', kind: 'text' }, { label: 'Total', kind: 'money' }], rows: [['=cmd()', '0098765', '1180.00']], totals: ['Total', '', '1180.00'], empty: 'None' }],
      notes: ['Note'],
    };
    expect(reportFileName(report)).toBe('payout-report-2026-03-01-to-2026-03-31.xlsx');
    const rows = readXlsx(reportWorkbook(report));
    expect(rows[0]![0]).toBe('Payout Report');
    expect(rows[1]![0]).toContain('GSTIN 32ABCDE1234F1Z5');
    const data = rows.find((row) => row[0] === '=cmd()')!;
    expect(data[1]).toBe('0098765');
    expect(Number(data[2])).toBe(1180);
    expect(rows.some((row) => row[0] === 'Total')).toBe(true);
  });
});
