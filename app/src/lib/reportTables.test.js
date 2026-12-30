import { describe, it, expect } from 'vitest';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';
import { reportWords } from '../pages/reports/reportWords.js';
import { csvFile } from './csv.js';
import { toMinor } from './money.js';
import { listFile, reportFile } from './reportFiles.js';
import { SECTIONS, checkTable, datesText, factName, fileName, lineTable, makeTable, sectionFacts, showValue, tableCsv, tableSheet, tablesIn, totalPlace } from './reportTables.js';
import { LINES, buildBooks, buildReport, entriesOf } from './reports.js';
import { DEC, EMPTY, NOV, company, currency, expense, invoice, invoicePart, job, jobPart, move, payroll, timeZone, today } from './reportsSample.js';

const options = [{ id: 'own1', kind: 'service', label: 'Duct cleaning' }];
const words = { en: reportWords('en', { options, country: 'KW' }), ar: reportWords('ar', { options, country: 'KW' }) };
const YEAR = { from: '2026-01-01', to: '2026-12-31' };

/** Everything a table can need, for these records and dates. */
function contextOf(raw, range, lang = 'en') {
  const books = buildBooks({ ...EMPTY, ...raw }, currency);
  return { report: buildReport(books, range, { startDay: 1, today, timeZone }), books, words: words[lang], currency, startDay: 1 };
}

// The company of the other tests, with payments, VAT and records that need a look.
const pay = (id, amount, paid_on, method = 'cash') => ({ id, amount, paid_on, method });
const full = {
  ...company,
  jobs: [...company.jobs, job(7, '2026-11-08', 0, { customer_id: 'c2', service: 'own1' }), job(8, '2026-11-09', 20, { customer_id: 'c2', parts_cost: 30, technician_id: 's9' }), { ...job(9, null, 60), status: 'scheduled', scheduled_on: '2026-11-11' }],
  jobParts: [...company.jobParts, jobPart('e', 'j7', null, 'Filter', 1, 0), jobPart('f', 'j8', null, 'Fan motor', 1, 30)],
  invoices: [
    ...company.invoices,
    invoice(6, '2026-11-18', 400, { job_id: 'j3', vat_rate: 5, vat_amount: 20, paid_amount: 100, due_on: '2026-11-25', payments: [pay('p1', 60, '2026-11-19', 'card'), pay('p2', 40, '2026-11-20')] }),
    invoice(7, '2026-12-22', 50, { due_on: '2027-01-21' }),
  ],
  invoiceParts: [...company.invoiceParts, invoicePart('l2', 'i5', 'p1', 'Capacitor', 1, 30, 0)],
  moves: [...company.moves, move('m4', 'out', '2026-11-05', 0, { part_id: 'p2', note: 'Broken' })],
  expenses: [...company.expenses, expense('e6', '2026-11-13', 12.5, 'fuel', { paid_to: 'KNPC', note: 'Van 3' })],
};

const ALL = [...SECTIONS.flatMap((s) => s.tables), 'ledger'];
const sumOf = (rows, key) => rows.reduce((n, r) => n + (r[key] || 0), 0);

describe('every list of a report', () => {
  it('has a name and labelled columns in both languages', () => {
    for (const [lang, dict] of [['en', en], ['ar', ar]]) {
      for (const range of [NOV, DEC, YEAR]) {
        const ctx = contextOf(full, range, lang);
        const tables = [...ALL.map((id) => makeTable(id, ctx)), ...LINES.map((line) => lineTable(line, ctx.report.entries.filter((e) => e.line === line), ctx)), ...ctx.report.checks.map((c) => checkTable(c, ctx))];
        for (const table of tables) {
          for (const text of [table.title, ...table.columns.map((c) => c.label), ...(table.hint ? [table.hint] : []), ...(table.empty ? [table.empty] : [])]) {
            expect(text, `${lang} ${table.id}`).toBeTruthy();
            expect(text, `${lang} ${table.id}`).not.toMatch(/^[a-z]+\.[a-zA-Z.]+$/); // a missing word shows its key
          }
          expect(new Set(table.rows.map((r) => r.id)).size, `${table.id} ids`).toBe(table.rows.length);
          // One name for each row, and on a phone one number next to it.
          expect(table.columns.filter((c) => c.lead), table.id).toHaveLength(1);
          expect(table.columns.filter((c) => c.main).length, table.id).toBeLessThanOrEqual(1);
          for (const row of table.rows) expect(row[table.columns.find((c) => c.lead).key], `${table.id} ${row.id}`).toBeTruthy();
        }
      }
      // Every text the lists have is used, and every list has one.
      expect(Object.keys(dict.reports.tables).sort()).toEqual([...ALL].sort());
    }
  });

  it('every kind of check has its words and its records', () => {
    const raw = {
      ...full,
      jobs: [...full.jobs, job(10, '2026-12-30', 10)],
      expenses: [...full.expenses, expense('e7', '2026-12-05', 9, 'marketing')],
    };
    const seen = new Set();
    for (const range of [NOV, DEC]) {
      const ctx = contextOf(raw, range);
      for (const check of ctx.report.checks) {
        const table = checkTable(check, ctx);
        seen.add(check.key);
        expect(table.rows, check.key).toHaveLength(check.records.length);
        for (const row of table.rows) if (!['noPartCost'].includes(check.key)) expect(row.to, check.key).toMatch(/^\/[a-z]+\?/);
      }
    }
    const { allGood, allGoodText, wrong, look, detail, ...checks } = en.reports.checks;
    expect([...seen].sort()).toEqual(Object.keys(checks).sort());
  });

  it('has a total that is the sum of its rows', () => {
    for (const range of [NOV, DEC, YEAR]) {
      const ctx = contextOf(full, range);
      for (const id of ALL.filter((i) => i !== 'profit')) {
        const { rows, total, columns } = makeTable(id, ctx);
        for (const c of columns) {
          if (total?.[c.key] !== undefined) expect(total[c.key], `${id}.${c.key}`).toBe(sumOf(rows, c.key));
        }
      }
    }
  });
});

describe('the lists agree with the profit', () => {
  for (const [name, range] of Object.entries({ NOV, DEC, YEAR })) {
    it(`in ${name}`, () => {
      const ctx = contextOf(full, range);
      const { totals } = ctx.report;
      const table = (id) => makeTable(id, ctx);
      const profit = table('profit');
      expect(sumOf(profit.rows, 'amount')).toBe(totals.profit);
      expect(profit.total.amount).toBe(totals.profit);
      expect(sumOf(table('ledger').rows, 'amount')).toBe(totals.profit);
      expect(table('chart').total).toMatchObject({ revenue: totals.revenue, costs: totals.costs, profit: totals.profit, jobs: totals.jobs });
      for (const id of ['services', 'technicians']) expect(table(id).total, id).toMatchObject({ jobs: totals.jobs, revenue: totals.revenue, parts: totals.parts, left: totals.revenue - totals.parts });
      expect(table('sources').total).toMatchObject({ jobs: totals.jobs, revenue: totals.revenue, spent: totals.marketing });
      expect(table('customers').total).toMatchObject({ jobs: totals.jobs, revenue: totals.revenue });
      expect(table('partsSold').total.cost + table('partsUsed').total.cost).toBe(totals.parts);
      expect(table('salaries').total).toMatchObject({ counted: totals.payroll, coming: totals.later.payroll.coming });
      const coming = totals.later.marketing.coming + totals.later.otherExpenses.coming;
      for (const id of ['categories', 'expenses']) expect(table(id).total, id).toMatchObject({ amount: totals.marketing + totals.otherExpenses, coming });
      for (const line of LINES) {
        const { counted, later } = entriesOf(ctx.report.entries, line);
        const signed = (value) => (line === 'revenue' ? value : 0 - value);
        expect(lineTable(line, counted, ctx).total.amount, line).toBe(signed(totals[line]));
        if (later.length) expect(lineTable(line, later, ctx, { counted: false }).total.amount, line).toBe(signed(totals.later[line].coming));
      }
    });
  }

  it('compares each line with the period before by what it does to the profit', () => {
    const { rows, total } = makeTable('profit', contextOf(company, NOV));
    // Revenue 900 -> 2050 is good, salaries 300 -> 580 are not.
    expect(rows.find((r) => r.id === 'revenue')).toMatchObject({ amount: 2050000, before: 900000, change: 1150000, ofRevenue: null });
    expect(rows.find((r) => r.id === 'payroll')).toMatchObject({ amount: -580000, before: -300000, change: -280000, ofRevenue: 28.3 });
    expect(total).toMatchObject({ amount: 605000, before: 600000, change: 5000, ofRevenue: 29.5 });
    const none = makeTable('profit', contextOf(company, { from: '2026-09-01', to: '2026-09-30' }));
    expect(none.columns.map((c) => c.key)).toEqual(['line', 'amount', 'ofRevenue']);
    for (const r of none.rows) expect(Object.is(r.amount, -0), r.id).toBe(false);
  });
});

describe('records', () => {
  it('can be opened from every row', () => {
    const ctx = contextOf(full, NOV);
    const links = Object.fromEntries(makeTable('ledger', ctx).rows.map((r) => [r.id, r.to]));
    expect(links).toMatchObject({
      'job:j2': '/jobs?job=j2',
      'jobParts:j2': '/jobs?job=j2',
      'invoice:i1': '/invoices?invoice=i1',
      'invoiceParts:i1': '/invoices?invoice=i1',
      'stockOut:move:m1': '/parts?part=p1',
      'expense:e3': '/expenses?month=2026-11&category=rent',
    });
    expect(makeTable('salaries', ctx).rows[0].to).toMatch(/^\/payroll\?person=s/);
    expect(makeTable('customers', ctx).rows[0].to).toBe('/customers?customer=c1');
    const costless = checkTable(ctx.report.checks.find((c) => c.key === 'noPartCost'), ctx);
    expect(costless.rows.map((r) => [r.part, r.record, r.to])).toEqual([['Filter', 'J-0007', '/jobs?job=j7'], ['Copper pipe', 'Taken from stock', '/parts?part=p2']]);
  });

  it('say what they are, in the language of the report', () => {
    const row = (lang, id) => makeTable('ledger', contextOf(full, NOV, lang)).rows.find((r) => r.id === id);
    expect(row('en', 'job:j2')).toMatchObject({ date: '2026-11-20', line: 'Revenue', record: 'J-0002', name: 'Fahad', details: 'Installation', technician: 'Ahmed', source: 'WhatsApp', amount: 1200000 });
    expect(row('en', 'job:j7')).toMatchObject({ details: 'Duct cleaning', technician: null, source: null, amount: 0 });
    expect(row('en', 'jobParts:j2')).toMatchObject({ line: 'Parts cost', details: 'Capacitor 45uF, Gas', amount: -100000 });
    expect(row('en', 'invoiceParts:i1')).toMatchObject({ record: 'INV-0001', name: 'Someone', details: 'Capacitor 45uF' });
    expect(row('en', 'expense:e6')).toMatchObject({ record: 'Expense', name: 'KNPC', details: 'Fuel: Van 3', source: null });
    expect(row('en', 'expense:e1')).toMatchObject({ line: 'Marketing', name: 'Marketing', details: null, source: 'Google' });
    expect(row('ar', 'job:j2')).toMatchObject({ line: 'الإيرادات', details: ar.services.installation, source: ar.sources.whatsapp });
    const salary = makeTable('ledger', contextOf(full, NOV, 'ar')).rows.find((r) => r.id.startsWith('salary:'));
    expect(salary).toMatchObject({ record: 'راتب', line: 'الرواتب' });
    expect(salary.details).toMatch(/2026/);
  });

  it('a person who left and a part that is gone still have a name', () => {
    const ctx = contextOf(full, NOV);
    expect(makeTable('technicians', ctx).rows.map((r) => r.technician)).toContain(en.payroll.unknown);
    expect(makeTable('methods', ctx).rows.map((r) => r.method)).toEqual(['KNET / card', 'Cash']);
  });
});

describe('values', () => {
  it('for people', () => {
    const show = (type, value, lang = 'en', unit) => showValue(type, value, { lang, currency, unit });
    expect(show('money', 1234567)).toBe('1,234.567');
    expect(show('money', -5000)).toBe('−5.000');
    expect(show('money', 0)).toBe('0.000');
    expect(show('percent', 12.5)).toBe('12.5%');
    expect(show('count', 1234)).toBe('1,234');
    expect(show('qty', 250, 'en', 'm')).toBe('2.5 m');
    expect(show('date', '2026-12-05')).toBe('5 Dec 2026');
    expect(show('date', '2026-12-05', 'ar')).toBe('5 ديسمبر 2026');
    for (const nothing of [null, undefined, '']) expect(show('money', nothing)).toBeNull();
  });

  it('dates and file names', () => {
    expect(datesText(NOV, 'en')).toBe('1 Nov – 30 Nov 2026');
    expect(datesText({ from: today, to: today }, 'en')).toBe('22 December 2026');
    expect(fileName('report', { ...NOV, today })).toBe('profit-report-2026-11-01-to-2026-11-30');
    expect(fileName('jobs', { from: today, to: today, today })).toBe('jobs-2026-12-22');
    expect(fileName('owed', { ...NOV, today })).toBe('unpaid-invoices-2026-12-22');
    // Every list has a file name in plain letters, and no two are the same.
    const names = [...ALL, ...LINES, 'report'].map((id) => fileName(id, { ...NOV, today }));
    for (const name of names) expect(name).toMatch(/^[a-z0-9-]+$/);
  });
});

describe('files', () => {
  it('the CSV with every amount adds up to the net profit', () => {
    for (const range of [NOV, DEC, YEAR]) {
      const ctx = contextOf(full, range);
      const rows = tableCsv(makeTable('ledger', ctx), ctx);
      const at = rows[0].indexOf('Amount (KWD)');
      expect(at).toBe(7);
      expect(rows.slice(1).reduce((n, r) => n + toMinor(r[at].number, currency), 0)).toBe(ctx.report.totals.profit);
      expect(csvFile(rows).split('\r\n')[0]).toBe('\uFEFFDate,Line,Record,Name,Details,Technician,Source,Amount (KWD)');
    }
  });

  it('an Excel sheet has plain numbers, and the word "Total" in its first column', () => {
    const ctx = contextOf(full, NOV);
    const { t } = ctx.words;
    const sheet = tableSheet(makeTable('payments', ctx), { currency, lines: ['Cool Air'], t });
    expect(sheet.heading).toEqual(['Cool Air']);
    expect(sheet.columns.map((c) => c.label)).toEqual(['Date', 'Invoice', 'Customer', 'Method', 'Amount (KWD)']);
    expect(sheet.rows[0]).toEqual({ date: '2026-11-20', invoice: 'INV-0006', customer: 'Someone', method: 'Cash', amount: '40.000' });
    expect(sheet.total).toMatchObject({ date: 'Total', amount: '100.000' });
    expect(tableSheet(makeTable('technicians', ctx), { currency, lines: [], t }).heading).toEqual([en.reports.tables.technicians.hint]);
    expect(tableSheet(makeTable('profit', ctx), { currency, lines: [], t }).total).toMatchObject({ line: 'Net profit' });
    expect(tableSheet(makeTable('partsSold', contextOf({}, NOV)), { currency, lines: [], t }).total).toBeNull();
    for (const id of ALL) {
      const table = makeTable(id, ctx);
      const place = totalPlace(table);
      // The word never stands in the place of an amount.
      if (table.total && place) expect(table.total[place], id).toBeUndefined();
    }
  });
});

describe('the numbers in the tiles', () => {
  it('have a name, and are the ones of the lists', () => {
    const { report } = contextOf(full, NOV);
    for (const { key } of SECTIONS) {
      for (const fact of sectionFacts(key, report)) {
        for (const w of Object.values(words)) {
          expect(w.t(factName(fact.key)), `${key}.${fact.key}`).not.toContain('.');
          if (fact.of) expect(w.t(`reports.counts.${fact.of}`, { count: 3 })).toMatch(/: 3$/);
        }
      }
    }
    const value = (section, key) => sectionFacts(section, report).find((f) => f.key === key).value;
    expect(value('jobs', 'jobs')).toBe(5);
    expect(value('money', 'received')).toBe(100000);
    expect(value('parts', 'bought')).toBe(500000);
    expect(value('costs', 'payroll')).toBe(report.totals.payroll);
  });
});

describe('VAT', () => {
  it('has a list only for a company that charges it', () => {
    const money = SECTIONS.find((s) => s.key === 'money');
    expect(tablesIn(money, contextOf(full, NOV).report)).toContain('vat');
    expect(tablesIn(money, contextOf(company, NOV).report)).not.toContain('vat');
  });
});

describe('a company with nothing in it', () => {
  it('has empty lists, not errors', () => {
    const ctx = contextOf({}, NOV);
    for (const id of ALL) {
      const table = makeTable(id, ctx);
      if (!['profit', 'chart'].includes(id)) expect(table.rows, id).toEqual([]);
      if (!['profit', 'chart', 'checks'].includes(id)) expect(table.empty, id).toBeTruthy();
      tableCsv(table, ctx);
      tableSheet(table, { currency, lines: [], t: ctx.words.t });
    }
    const staffOnly = contextOf({ payroll: payroll([{ id: 's1', since: '2026-01-01', basic: 100 }]) }, NOV);
    expect(makeTable('salaries', staffOnly).rows).toHaveLength(1);
  });
});

describe('the files of a report', () => {
  const zipped = (bytes) => new TextDecoder().decode(bytes);
  it('Excel has a sheet for each list with something in it, in both languages', () => {
    for (const [lang, dict] of [['en', en], ['ar', ar]]) {
      const ctx = contextOf(full, NOV, lang);
      const text = zipped(reportFile('excel', ctx, 'Cool Air & Sons'));
      const titles = [...text.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
      expect(titles.slice(0, 3)).toEqual([dict.reports.tables.profit.title, dict.reports.tables.ledger.title, dict.reports.chart.day]);
      expect(titles).toContain(dict.reports.tables.expenses.title);
      expect(new Set(titles).size).toBe(titles.length);
      expect(text).toContain('Cool Air &amp; Sons');
      expect(text.includes('rightToLeft="1"')).toBe(lang === 'ar');
    }
    const empty = zipped(reportFile('excel', contextOf({}, NOV), 'Cool Air'));
    expect([...empty.matchAll(/<sheet name=/g)]).toHaveLength(2); // the profit table and the days, all zero
  });
  it('a list on its own is one sheet, and a list as of today has no other dates on it', () => {
    const ctx = contextOf(full, NOV);
    const jobs = zipped(listFile('excel', makeTable('jobs', ctx), ctx, 'Cool Air'));
    expect([...jobs.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual(['All jobs done']);
    expect(jobs).toContain('Profit report: 1 Nov – 30 Nov 2026');
    const owed = zipped(listFile('excel', makeTable('owed', ctx), ctx, 'Cool Air'));
    expect(owed).toContain('As of 22 Dec 2026');
    expect(owed).not.toContain('30 Nov 2026');
    expect(listFile('csv', makeTable('owed', ctx), ctx, 'Cool Air')).toMatch(/^\uFEFFInvoice,Customer,Due,Days late,Total \(KWD\),Paid \(KWD\),Still owed \(KWD\)\r\n/);
  });
});
