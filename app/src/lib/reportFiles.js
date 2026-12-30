// A report as a file: Excel or CSV. The file is made on the person's own device and saved there. Nothing is
// sent anywhere, and nothing is stored in the database. (The PDF is a page of its own, see ReportPrint.jsx.)
import { csvFile } from './csv.js';
import { decimalsFor } from './money.js';
import { AS_OF_TODAY, SECTIONS, datesText, makeTable, tableCsv, tableSheet, tablesIn } from './reportTables.js';
import { xlsxFile } from './xlsx.js';

export const FILE_KINDS = {
  excel: { ending: 'xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  csv: { ending: 'csv', type: 'text/csv;charset=utf-8' },
};

/** ctx: see reportTables.js. company: the name that stands at the top of each sheet. */
function sheetOf(table, ctx, company) {
  const { report, words, currency } = ctx;
  const { t, lang } = words;
  // A list that is as of today says so itself.
  const dates = AS_OF_TODAY.includes(table.id) ? [] : [`${t('reports.title')}: ${datesText(report, lang)}`];
  return tableSheet(table, { currency, t, lines: [company, ...dates] });
}

const workbook = (tables, ctx, company) => xlsxFile(tables.map((table) => sheetOf(table, ctx, company)), { rtl: ctx.words.lang === 'ar', decimals: decimalsFor(ctx.currency) });

/** The whole report. Excel: a sheet for each list with something in it. CSV: every amount behind the profit. */
export function reportFile(kind, ctx, company) {
  if (kind === 'csv') return csvFile(tableCsv(makeTable('ledger', ctx), ctx));
  // The profit first, then every amount behind it, then the sections one by one.
  const [profit, ...others] = SECTIONS.flatMap((section) => tablesIn(section, ctx.report));
  const tables = [profit, 'ledger', ...others].map((id) => makeTable(id, ctx));
  return workbook(tables.filter((table) => table.rows.length > 0), ctx, company);
}

/** One list on its own. */
export function listFile(kind, table, ctx, company) {
  return kind === 'csv' ? csvFile(tableCsv(table, ctx)) : workbook([table], ctx, company);
}

/** The file for the share menu of an iPhone, or null when this phone can't share files. */
export function shareable(kind, name, content) {
  const { ending, type } = FILE_KINDS[kind];
  const file = new File([content], `${name}.${ending}`, { type });
  return navigator.canShare?.({ files: [file] }) ? file : null;
}

/** Saves a file on this device. name: without its ending. */
export function saveFile(kind, name, content) {
  const { ending, type } = FILE_KINDS[kind];
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${ending}`;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phones ask first and only then read the file, so it has to stay a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return link.download;
}
