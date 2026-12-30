import { describe, it, expect } from 'vitest';
import { columnName, crc32, excelDate, sheetNames, xlsxFile, zipFile } from './xlsx.js';

/** Reads a zip back the way a program does: from the list at its end. Checks every length and checksum. */
function unzip(bytes) {
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const files = {};
  let at = view.getUint32(end + 16, true);
  expect(at + view.getUint32(end + 12, true)).toBe(end);
  for (let i = 0; i < view.getUint16(end + 10, true); i += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const start = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(start, true)).toBe(0x04034b50);
    const from = start + 30 + view.getUint16(start + 26, true);
    const data = bytes.subarray(from, from + size);
    expect(crc32(data)).toBe(crc);
    files[name] = new TextDecoder().decode(data);
    at += 46 + nameLength;
  }
  expect(at).toBe(end);
  return files;
}

const columns = [
  { key: 'name', label: 'Customer', type: 'text' },
  { key: 'day', label: 'Date', type: 'date' },
  { key: 'jobs', label: 'Jobs', type: 'count' },
  { key: 'amount', label: 'Amount', type: 'money' },
  { key: 'share', label: 'Share', type: 'percent' },
  { key: 'qty', label: 'Quantity', type: 'number' },
];
const sheet = {
  name: 'Customers',
  heading: ['Cool Air', '1 – 31 Dec 2026'],
  columns,
  rows: [
    { name: 'Fahad & "Sons" <Co>', day: '2026-12-31', jobs: 3, amount: '-1250.500', share: 33.3, qty: '2.5' },
    { name: 'فهد', day: null, jobs: 0, amount: '0.000', share: null, qty: null },
  ],
  total: { name: 'Total', jobs: 3, amount: '-1250.500' },
};
const read = (sheets, options) => unzip(xlsxFile(sheets, options));

describe('Excel files', () => {
  it('have the files Excel needs, each one correct XML', () => {
    const files = read([sheet, { ...sheet, name: 'Jobs' }]);
    expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/styles.xml', 'xl/sharedStrings.xml']);
    for (const [name, text] of Object.entries(files)) {
      expect(text.startsWith('<?xml version="1.0"'), name).toBe(true);
      // Every tag that opens also closes.
      const open = [];
      for (const [, close, tag, , self] of text.matchAll(/<(\/?)([A-Za-z][\w:]*)((?:\s[^<>]*?)?)(\/?)>/g)) {
        if (close) expect(open.pop(), name).toBe(tag);
        else if (!self) open.push(tag);
      }
      expect(open, name).toEqual([]);
    }
  });
  it('keep numbers and dates as real numbers and dates', () => {
    const xml = read([sheet])['xl/worksheets/sheet1.xml'];
    // Heading in rows 1 and 2, an empty row, the column names in row 4.
    expect(xml).toContain('<c r="B5" s="6"><v>46387</v></c>');
    expect(xml).toContain('<c r="C5" s="7"><v>3</v></c>');
    expect(xml).toContain('<c r="D5" s="8"><v>-1250.500</v></c>');
    expect(xml).toContain('<c r="E5" s="9"><v>0.333</v></c>');
    expect(xml).toContain('<c r="F5" s="10"><v>2.5</v></c>');
    // Nothing is an empty cell, zero is a zero.
    expect(xml).toContain('<c r="B6" s="6"/><c r="C6" s="7"><v>0</v></c><c r="D6" s="8"><v>0.000</v></c><c r="E6" s="9"/>');
    // The total is bold: the same looks, six further on.
    expect(xml).toContain('<c r="D7" s="14"><v>-1250.500</v></c>');
    expect(xml).toContain('ySplit="4" topLeftCell="A5"');
    expect(xml).toContain('<dimension ref="A1:F7"/>');
  });
  it('write names safely and only once', () => {
    const files = read([sheet]);
    const strings = [...files['xl/sharedStrings.xml'].matchAll(/<t>([^<]*)<\/t>/g)].map((m) => m[1]);
    expect(strings).toContain('Fahad &amp; &quot;Sons&quot; &lt;Co&gt;');
    expect(strings).toContain('فهد');
    expect(new Set(strings).size).toBe(strings.length);
    expect(files['xl/sharedStrings.xml']).toContain(`uniqueCount="${strings.length}"`);
  });
  it('leave out characters that would make Excel refuse the file', () => {
    const bad = { ...sheet, rows: [{ name: 'a\u0000b\u000Bc\uFFFFd \uD83D e😀f\nline 2' }], total: null };
    expect(read([bad])['xl/sharedStrings.xml']).toContain('<t>abcd  e😀f\nline 2</t>');
    // Spaces at the start or the end only stay when the file says so.
    expect(read([{ ...bad, rows: [{ name: ' a ' }] }])['xl/sharedStrings.xml']).toContain('<t xml:space="preserve"> a </t>');
  });
  it('run from right to left in Arabic, with the decimals of the currency', () => {
    const ar = read([sheet], { rtl: true, decimals: 2 });
    expect(ar['xl/worksheets/sheet1.xml']).toContain('rightToLeft="1"');
    expect(ar['xl/styles.xml']).toContain('formatCode="#,##0.00"');
    const en = read([sheet], { decimals: 0 });
    expect(en['xl/worksheets/sheet1.xml']).not.toContain('rightToLeft');
    expect(en['xl/styles.xml']).toContain('formatCode="#,##0"/>');
  });
  it('work without a heading, rows or a total', () => {
    const xml = read([{ name: 'Empty', columns: columns.slice(0, 1), rows: [] }])['xl/worksheets/sheet1.xml'];
    expect(xml).toContain('<sheetData><row r="1"><c r="A1" s="3" t="s"><v>0</v></c></row></sheetData>');
  });
});

describe('the small rules of Excel', () => {
  it('columns are A to Z, then AA', () => {
    expect([1, 2, 26, 27, 52, 53, 702, 703].map(columnName)).toEqual(['A', 'B', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
  it('dates are counted in days', () => {
    expect(excelDate('1900-03-01')).toBe(61);
    expect(excelDate('2000-01-01')).toBe(36526);
    expect(excelDate('2026-12-22')).toBe(46378);
  });
  it('sheet names are short, allowed and different', () => {
    expect(sheetNames(['Jobs', 'jobs', 'A/B: [C]*?', '', "'x'"])).toEqual(['Jobs', 'jobs 2', 'A B C', 'Sheet', 'x']);
    const long = sheetNames(['Parts inside the service price or taken out', 'Parts inside the service price or taken home']);
    expect(long).toEqual(['Parts inside the service price', 'Parts inside the service pric 2']);
    expect(long.every((n) => n.length <= 31)).toBe(true);
  });
  it('checksums are the ones every zip program uses', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(unzip(zipFile([{ name: 'a.txt', bytes: new TextEncoder().encode('hello') }, { name: 'b/c.txt', bytes: new Uint8Array() }]))).toEqual({ 'a.txt': 'hello', 'b/c.txt': '' });
  });
});
