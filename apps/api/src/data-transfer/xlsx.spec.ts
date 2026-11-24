// Unit tests for the Excel (.xlsx) writer and reader and the ZIP code under them.
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readXlsx, toXlsx } from './xlsx.js';
import { unzip, zipStore } from './zip.js';

describe('Excel workbooks', () => {
  // Proves a written workbook reads back to the same text, numbers stay numbers, and special characters survive.
  it('round-trips a sheet through toXlsx and readXlsx', () => {
    const header = ['Guest name', 'Phone', 'Rate'];
    const rows = [
      ['Anna <"Annie"> & Lee', '+91 98765 43210', '3500.00'],
      ['José', '', '0'],
      ['=1+1', '0098', '-12.5'],
    ];
    const file = toXlsx('Guests', header, rows, new Set([2]));
    expect(file.subarray(0, 2).toString()).toBe('PK');
    expect(readXlsx(file)).toEqual([header, ['Anna <"Annie"> & Lee', '+91 98765 43210', '3500.00'], ['José', '', '0'], ['=1+1', '0098', '-12.5']]);
    const sheet = unzip(file).get('xl/worksheets/sheet1.xml')!.toString('utf8');
    // The rate is a number; the phone and the formula-like text are text (never a formula).
    expect(sheet).toContain('<c r="C2"><v>3500.00</v></c>');
    expect(sheet).toContain('<c r="A4" t="inlineStr"><is><t xml:space="preserve">=1+1</t></is></c>');
    expect(sheet).not.toContain('<f>');
  });

  // Proves a workbook as Excel saves it (deflated parts, shared strings, a gap in the cells, a number) is read.
  it('reads an Excel-style workbook with shared strings and deflated parts', () => {
    const part = (name: string, text: string) => ({ name, data: Buffer.from(text, 'utf8') });
    const stored = zipStore([
      part('xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="Data" sheetId="1" r:id="rId7"/></sheets></workbook>'),
      part('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId7" Type="worksheet" Target="worksheets/data.xml"/></Relationships>'),
      part('xl/sharedStrings.xml', '<sst><si><t>Name</t></si><si><t>Room</t></si><si><r><t>Ravi </t></r><r><t>Kumar</t></r></si></sst>'),
      part(
        'xl/worksheets/data.xml',
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>101</v></c></row></sheetData></worksheet>',
      ),
    ]);
    // Re-pack the same parts deflated, as Excel does.
    const parts = unzip(stored);
    const deflated = deflateZip([...parts].map(([name, data]) => ({ name, data })));
    expect(readXlsx(deflated)).toEqual([
      ['Name', '', 'Room'],
      ['Ravi Kumar', '', '101'],
    ]);
  });

  // Proves files that are not workbooks are refused.
  it('refuses files that are not workbooks', () => {
    expect(() => readXlsx(Buffer.from('Name,Room\nA,101'))).toThrow();
    expect(() => readXlsx(zipStore([{ name: 'hello.txt', data: Buffer.from('hi') }]))).toThrow('Not an Excel workbook.');
  });
});

// Builds a ZIP archive with deflated entries (test helper mirroring zipStore).
function deflateZip(files: { name: string; data: Buffer }[]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (data: Buffer) => {
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const packed = deflateRawSync(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(file.data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(file.data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const size = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
