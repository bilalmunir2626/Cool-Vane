// Excel files (.xlsx), made in the browser without any extra library.
//
// An .xlsx file is a zip of small XML files. This writes the few of them that Excel needs: a sheet for each
// list, with real numbers and real dates (so people can sum and sort them), bold headings, column widths and,
// in Arabic, sheets that run from right to left.
//
// It opens the same on every computer. A CSV file does not: on a computer that uses ";" as its list separator,
// like many in the Gulf, Excel puts a whole CSV line in one column.

// ---------- The zip around it ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip file of [{ name, bytes }], stored as they are (not compressed). Names are plain English letters. */
export function zipFile(files) {
  const encoder = new TextEncoder();
  const list = files.map(({ name, bytes }) => ({ name: encoder.encode(name), bytes, crc: crc32(bytes) }));
  const size = list.reduce((n, f) => n + 30 + 46 + 2 * f.name.length + f.bytes.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v) => {
    view.setUint16(at, v, true);
    at += 2;
  };
  const u32 = (v) => {
    view.setUint32(at, v, true);
    at += 4;
  };
  const put = (bytes) => {
    out.set(bytes, at);
    at += bytes.length;
  };
  // What both the file itself and the list at the end say about it.
  const facts = (f) => {
    u16(20); // zip version 2.0
    u16(0);
    u16(0); // not compressed
    u16(0); // time and date: 1 January 1980, the first day a zip knows
    u16(0x21);
    u32(f.crc);
    u32(f.bytes.length);
    u32(f.bytes.length);
    u16(f.name.length);
    u16(0);
  };
  for (const f of list) {
    f.at = at;
    u32(0x04034b50);
    facts(f);
    put(f.name);
    put(f.bytes);
  }
  const start = at;
  for (const f of list) {
    u32(0x02014b50);
    u16(20);
    facts(f);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(f.at);
    put(f.name);
  }
  const length = at - start;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(list.length);
  u16(list.length);
  u32(length);
  u32(start);
  u16(0);
  return out;
}

// ---------- The sheets ----------

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';

const NOT_IN_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/;

/** Text for inside XML. One character that XML does not allow would make Excel refuse the whole file. */
function xml(text) {
  let s = String(text ?? '');
  // Going through whole characters keeps an emoji (two halves) and drops a half one, left by a text that was cut.
  if (NOT_IN_XML.test(s)) s = [...s].filter((char) => char.length === 2 || !NOT_IN_XML.test(char)).join('');
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 1 -> A, 27 -> AA */
export function columnName(n) {
  let name = '';
  for (let left = n; left > 0; left = Math.floor((left - 1) / 26)) name = String.fromCharCode(65 + ((left - 1) % 26)) + name;
  return name;
}

/** Excel counts days from 30 December 1899. */
export function excelDate(day) {
  return Math.round((Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) - Date.UTC(1899, 11, 30)) / 86400000);
}

/** A sheet name Excel accepts: at most 31 characters, without : \ / ? * [ ], and no name twice. */
export function sheetNames(names) {
  const used = new Set();
  return names.map((name) => {
    const clean = String(name).replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s']+|[\s']+$/g, '') || 'Sheet';
    let found = clean.slice(0, 31).trim();
    for (let n = 2; used.has(found.toLowerCase()); n += 1) found = `${clean.slice(0, 31 - String(n).length - 1).trim()} ${n}`;
    used.add(found.toLowerCase());
    return found;
  });
}

const TYPES = ['text', 'date', 'count', 'money', 'percent', 'number'];
// The looks a cell can have. The number of a look is its place in <cellXfs> below.
const LOOK = { plain: 0, title: 1, small: 2, headText: 3, headNumber: 4, body: 5, total: 5 + TYPES.length };

function stylesXml(decimals, rtl) {
  const money = decimals > 0 ? `#,##0.${'0'.repeat(decimals)}` : '#,##0';
  const formats = { text: 0, date: 164, count: 3, money: 165, percent: 166, number: 0 };
  // Words start where a line starts. Numbers are on the right in Arabic too, so the decimals stand below each other.
  const side = (type) => (type === 'text' || type === 'date' ? (rtl ? 'right' : 'left') : 'right');
  const look = (type, { font = 0, fill = 0, border = 0, format = 0, wrap = false, middle = false } = {}) =>
    `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${side(type)}" vertical="${middle ? 'center' : 'top'}"${wrap ? ' wrapText="1"' : ''} indent="1"/></xf>`;
  const cell = (type, more) => look(type, { format: formats[type], wrap: type === 'text', ...more });
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    look('text', { font: 2, middle: true }),
    look('text', { font: 3 }),
    look('text', { font: 1, fill: 2, border: 1, wrap: true, middle: true }),
    look('count', { font: 1, fill: 2, border: 1, wrap: true, middle: true }),
    ...TYPES.map((type) => cell(type)),
    ...TYPES.map((type) => cell(type, { font: 1, border: 2 })),
  ];
  const line = (edge, color) => `<${edge} style="thin"><color rgb="FF${color}"/></${edge}>`;
  const font = (size, more = '') => `<font>${more.includes('<b/>') ? '<b/>' : ''}<sz val="${size}"/>${more.replace('<b/>', '')}<name val="Calibri"/><family val="2"/></font>`;
  return `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="${money}"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>\
<fonts count="4">${font(11)}${font(11, '<b/>')}${font(16, '<b/><color rgb="FF0B4F9C"/>')}${font(11, '<color rgb="FF5B6B7F"/>')}</fonts>\
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FB"/><bgColor indexed="64"/></patternFill></fill></fills>\
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/>${line('bottom', '0B4F9C')}<diagonal/></border><border><left/><right/>${line('top', '8A97A8')}<bottom/><diagonal/></border></borders>\
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>\
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

/** How many letters the longest line of a text has. */
const widthOf = (text) => String(text ?? '').split('\n').reduce((most, line) => Math.max(most, line.length), 0);

function sheetXml(sheet, { rtl, decimals, text }) {
  const { heading = [], columns, rows, total = null } = sheet;
  const lines = [];
  const widths = columns.map((c) => Math.min(28, widthOf(c.label) + 4));
  const cellXml = (ref, value, type, look) => {
    if (value === null || value === undefined || value === '') return look === LOOK.plain ? '' : `<c r="${ref}" s="${look}"/>`;
    if (type === 'text') return `<c r="${ref}" s="${look}" t="s"><v>${text(value)}</v></c>`;
    const number = type === 'date' ? excelDate(value) : type === 'percent' ? Math.round(value * 10) / 1000 : value;
    return `<c r="${ref}" s="${look}"><v>${number}</v></c>`;
  };
  const line = (cells, extra = '') => {
    const n = lines.length + 1;
    lines.push(`<row r="${n}"${extra}>${cells.map((make, i) => make(`${columnName(i + 1)}${n}`)).join('')}</row>`);
  };
  heading.forEach((words, i) => line([(ref) => cellXml(ref, words, 'text', i === 0 ? LOOK.title : LOOK.small)], i === 0 ? ' ht="24" customHeight="1"' : ''));
  if (heading.length > 0) line([]);
  line(columns.map((c) => (ref) => cellXml(ref, c.label, 'text', c.type === 'text' || c.type === 'date' ? LOOK.headText : LOOK.headNumber)));
  const top = lines.length;
  // A column with dates can have a word in its last row: "Total".
  const typeOf = (c, value) => (c.type === 'date' && value && !/^\d{4}-\d\d-\d\d$/.test(value) ? 'text' : c.type);
  const body = (row, look) =>
    line(
      columns.map((c) => (ref) => {
        const type = typeOf(c, row[c.key]);
        return cellXml(ref, row[c.key], type, look + TYPES.indexOf(type));
      }),
    );
  for (const row of rows) body(row, LOOK.body);
  if (total) body(total, LOOK.total);
  for (const row of total ? [...rows, total] : rows) {
    columns.forEach((c, i) => {
      const value = row[c.key];
      // The commas between the thousands take room too.
      const room = c.type === 'date' ? 11 : c.type === 'money' ? widthOf(value) * 1.2 + (decimals ? 1 : 0) : widthOf(value);
      widths[i] = Math.max(widths[i], Math.min(50, room + 4));
    });
  }
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${columnName(columns.length)}${lines.length}"/>\
<sheetViews><sheetView${rtl ? ' rightToLeft="1"' : ''} workbookViewId="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${top + 1}" sqref="A${top + 1}"/></sheetView></sheetViews>\
<sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(9, Math.round(w * 10) / 10)}" customWidth="1"/>`).join('')}</cols>\
<sheetData>${lines.join('')}</sheetData>\
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
}

/**
 * The whole file as bytes.
 * sheets: [{ name, heading: ['Big line', 'small line'], columns: [{ key, label, type }], rows, total }]
 *   type: text, date ("2026-12-31"), count, money ("12.500"), percent (12.5 for 12.5%) or number.
 *   A row has a value for each column key. null or nothing leaves the cell empty.
 * rtl: Arabic, so the sheets run from right to left. decimals: how many the currency has.
 */
export function xlsxFile(sheets, { rtl = false, decimals = 3 } = {}) {
  const strings = new Map();
  let used = 0;
  const text = (value) => {
    const key = String(value);
    used += 1;
    if (!strings.has(key)) strings.set(key, strings.size);
    return strings.get(key);
  };
  const names = sheetNames(sheets.map((s) => s.name));
  const parts = sheets.map((s) => sheetXml(s, { rtl, decimals, text }));
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${parts.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>${names.map((name, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${parts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${parts.length + 1}" Type="${RELS}/styles" Target="styles.xml"/><Relationship Id="rId${parts.length + 2}" Type="${RELS}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    ...Object.fromEntries(parts.map((part, i) => [`xl/worksheets/sheet${i + 1}.xml`, part])),
    'xl/styles.xml': stylesXml(decimals, rtl),
    'xl/sharedStrings.xml': `${HEAD}<sst xmlns="${MAIN}" count="${used}" uniqueCount="${strings.size}">${[...strings.keys()].map((s) => `<si><t${s === s.trim() ? '' : ' xml:space="preserve"'}>${xml(s)}</t></si>`).join('')}</sst>`,
  };
  const encoder = new TextEncoder();
  return zipFile(Object.entries(files).map(([name, content]) => ({ name, bytes: encoder.encode(content) })));
}
