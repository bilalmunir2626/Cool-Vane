import { describe, it, expect } from 'vitest';
import { csvFile, safeText } from './csv.js';

const n = (number) => ({ number });
const lines = (rows) => csvFile(rows).slice(1).split('\r\n');

describe('CSV files', () => {
  it('start with the mark that makes Excel read Arabic, and end every line the way Excel does', () => {
    const file = csvFile([['العميل', 'المبلغ'], ['فهد', n('12.500')]]);
    expect(file).toBe('\uFEFFالعميل,المبلغ\r\nفهد,12.500\r\n');
    expect([...new TextEncoder().encode(file)].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
  });
  it('keep commas, quotes and new lines inside their own cell', () => {
    expect(lines([['Block 4, Street 2', 'He said "ok"', 'a\r\nb', ' space ']])[0]).toBe('"Block 4, Street 2","He said ""ok""","a\nb"," space "');
  });
  it('leave an empty cell for nothing', () => {
    expect(lines([['a', null, undefined, '', 'b']])[0]).toBe('a,,,,b');
  });
  it('never let a name run as a formula', () => {
    for (const text of ['=1+1', '+965', '-5', '@SUM(A1)', '\tx']) expect(safeText(text)).toBe(`'${text}`);
    expect(safeText('Ahmed = boss')).toBe('Ahmed = boss');
    // A real amount below zero is a number, not a text.
    expect(lines([[n('-12.500'), '-12.500']])[0]).toBe("-12.500,'-12.500");
  });
});
