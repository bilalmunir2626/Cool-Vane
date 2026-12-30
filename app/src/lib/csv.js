// CSV files: a plain table that Excel, Google Sheets, Numbers and accounting programs can all read.
//
// * The file starts with a small mark (BOM), so Excel shows Arabic letters the right way.
// * Numbers and dates are written plainly (1250.500 and 2026-12-31), the same in every language and country,
//   so any program can calculate with them.
// * Excel runs a text that starts with = + - or @ as a formula. A name someone typed must never be able to do
//   that, so such a text gets an apostrophe in front.

const BOM = '\uFEFF';

/** A text a person typed, safe to open in Excel. */
export function safeText(text) {
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  return /^[=+\-@\t]/.test(s) ? `'${s}` : s;
}

const quoted = (s) => (/[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * rows: lists of cells, the headings first. A cell is a text, a plain number written as { number: '12.500' },
 * or null for nothing.
 */
export function csvFile(rows) {
  const cell = (c) => {
    if (c === null || c === undefined) return '';
    return typeof c === 'object' ? c.number : quoted(safeText(c));
  };
  return `${BOM}${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
