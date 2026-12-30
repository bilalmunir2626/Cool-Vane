// Every list of a report as a table: the same rows on the page, in the PDF, in Excel and in a CSV file.
//
// A table is { id, title, hint, empty, columns, rows, total }.
//   columns  [{ key, type, label }] with a few extra wishes for the page:
//              lead   the name of the row, big and first on a phone
//              main   the number that matters most, next to the name on a phone
//              plain  needs no label on a phone (a date or a name explains itself)
//              tag    shown as a small coloured label
//   rows     [{ id, to, muted, staff, icon, unit, ...one value for each column }]
//              to     the page where this record can be opened. muted: not a real group ("No service chosen")
//              staff  the person, for the round picture. icon: the category, for its picture. unit: of a quantity
//   total    one more row, or null
//   bars     the column that the page also draws as a small bar in each row, or null
//
// Types: text, date ("2026-12-31"), count, percent (12.5), money (minor units) and qty (hundredths).
// Nothing means null, so a file has an empty cell there and the page a dash.
import { basisToString, formatAmount, invoiceNumber } from './invoices.js';
import { hundredthsToString, jobNumber } from './jobs.js';
import { toDecimalString } from './money.js';
import { formatSpan, monthOf } from './months.js';
import { formatQty } from './parts.js';
import { COST_LINES, LATER_LINES, LINES, percentOf } from './reports.js';
import { formatDateKey, formatMonth } from './time.js';

/** The parts of the report, and the tables in each of them. */
export const SECTIONS = [
  { key: 'profit', tables: ['profit', 'chart'] },
  { key: 'jobs', tables: ['services', 'jobs'] },
  { key: 'technicians', tables: ['technicians'] },
  { key: 'leads', tables: ['sources', 'lostReasons'] },
  { key: 'customers', tables: ['customers'] },
  { key: 'money', tables: ['methods', 'owed', 'toInvoice', 'vat', 'payments'] },
  { key: 'parts', tables: ['partsSold', 'partsUsed', 'stockBought'] },
  { key: 'costs', tables: ['salaries', 'categories', 'expenses'] },
  { key: 'checks', tables: ['checks'] },
];

/** These lists say how things stand today, whatever dates were chosen. */
export const AS_OF_TODAY = ['owed', 'toInvoice'];

/** The tables a section has in this report. VAT is only there for a company that charges it. */
export function tablesIn({ tables }, report) {
  return tables.filter((id) => id !== 'vat' || report.money.vat.rows.some((v) => v.key > 0));
}

const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] || 0), 0);
const totals = (rows, keys) => Object.fromEntries(keys.map((key) => [key, sum(rows, key)]));

const jobLink = (job) => `/jobs?job=${job.id}`;
const invoiceLink = (invoice) => `/invoices?invoice=${invoice.id}`;
const partLink = (id) => (id ? `/parts?part=${id}` : null);
// A part is on a job or on an invoice. Only an invoice has a date of issue.
const recordLink = (record) => (record.issuedOn ? invoiceLink(record) : jobLink(record));
const recordNumber = (record) => (record.issuedOn ? invoiceNumber(record.number) : jobNumber(record.number));

/** Names and words in the language of the report. words: { t, lang, label(kind, value) }, see reportWords.js. */
function namesOf({ books, words }) {
  const { t, label } = words;
  const customer = (id) => books.customers.get(id)?.name || '—';
  const person = (id) => books.staff.get(id)?.name || t('payroll.unknown');
  return {
    customer,
    person,
    // The name on the invoice can be another one than the customer's own, like the name of a company.
    billTo: (invoice) => invoice.billName || customer(invoice.customerId),
    part: (line) => line.name || t('reports.none.part'),
    service: (key) => (key ? label('service', key) : t('reports.none.service')),
    source: (key) => (key ? label('lead_source', key) : t('reports.none.source')),
    category: (key) => label('expense_category', key),
    technician: (key) => (key ? person(key) : t('reports.none.technician')),
  };
}

/** Where a record behind an amount can be opened. */
function linkOf(entry, startDay) {
  const { type, record } = entry;
  if (type === 'job' || type === 'jobParts') return jobLink(record);
  if (type === 'invoice' || type === 'invoiceParts') return invoiceLink(record);
  if (type === 'stockOut') return partLink(record.partId);
  if (type === 'salary') return `/payroll?person=${record.personId}`;
  return `/expenses?${new URLSearchParams({ month: monthOf(record.spentOn, startDay), category: record.category })}`;
}

/** The records behind amounts, whatever they are, in the same columns. */
function entryRows(entries, ctx) {
  const { books, words, startDay } = ctx;
  const { t, lang } = words;
  const names = namesOf(ctx);
  const partsOf = new Map();
  const partNames = (record) => {
    if (partsOf.size === 0) for (const l of books.partLines) partsOf.set(l.record, [...(partsOf.get(l.record) || []), names.part(l)]);
    return [...new Set(partsOf.get(record) || [])].join(lang === 'ar' ? '، ' : ', ');
  };
  const describe = {
    job: (job) => ({ record: jobNumber(job.number), name: names.customer(job.customerId), details: job.service ? names.service(job.service) : null }),
    jobParts: (job) => ({ record: jobNumber(job.number), name: names.customer(job.customerId), details: partNames(job) }),
    invoice: (invoice) => ({ record: invoiceNumber(invoice.number), name: names.billTo(invoice), details: t('reports.records.invoice') }),
    invoiceParts: (invoice) => ({ record: invoiceNumber(invoice.number), name: names.billTo(invoice), details: partNames(invoice) }),
    stockOut: (move) => ({ record: t('reports.records.stockOut'), name: names.part(move), details: move.note || null }),
    salary: (salary) => ({ record: t('reports.records.salary'), name: names.person(salary.personId), details: formatMonth(salary.month, lang) }),
    expense: (expense) => ({ record: t('reports.records.expense'), name: expense.paidTo || names.category(expense.category), details: [expense.paidTo && names.category(expense.category), expense.note].filter(Boolean).join(': ') || null }),
  };
  return entries.map((e) => {
    const { record, type } = e;
    const isJob = type === 'job' || type === 'jobParts';
    return {
      id: e.key,
      to: linkOf(e, startDay),
      date: e.day,
      line: t(`dashboard.${e.line}`),
      ...describe[type](record),
      technician: isJob && record.technicianId ? names.person(record.technicianId) : null,
      source: (isJob || type === 'expense') && record.source ? names.source(record.source) : null,
      amount: e.amount,
    };
  });
}

const entryColumns = [
  ['date', 'date', { plain: true }],
  ['name', 'text', { lead: true }],
  ['record', 'text', { plain: true }],
  ['details', 'text', { plain: true }],
  ['amount', 'money', { main: true }],
];

/** Rows that belong to no service or technician, so that the table adds up to the profit table. */
function outsideRows(report, key, t) {
  const { direct, parts } = report;
  const rows = [];
  if (direct.invoices > 0) rows.push({ id: 'direct', muted: true, [key]: t('reports.none.job'), revenue: direct.revenue, parts: direct.parts, left: direct.left });
  if (parts.used.takenOut > 0) rows.push({ id: 'takenOut', muted: true, [key]: t('dashboard.partsMoney.outCost'), revenue: 0, parts: parts.used.takenOut, left: -parts.used.takenOut });
  return rows;
}

const jobRows = (groups, key, name) =>
  groups.map((g) => ({ id: g.key ?? 'none', muted: g.key === null, [key]: name(g.key), jobs: g.jobs, average: g.average, revenue: g.revenue, parts: g.parts, left: g.left }));

const jobGroupColumns = (key) => [
  [key, 'text', { lead: true }],
  ['jobs', 'count'],
  ['average', 'money'],
  ['revenue', 'money', { main: true }],
  ['parts', 'money'],
  ['left', 'money'],
];

/** What a column of the chart is called: a day, a month or a year. */
export function periodName(column, unit, lang) {
  if (unit === 'day') return formatDateKey(column.key, lang, { day: 'numeric', month: 'short', year: 'numeric' });
  return unit === 'month' ? formatMonth(column.key, lang) : column.key;
}

/** Everything a table needs: ctx is { report, books, words, currency, startDay }. */
const MAKERS = {
  profit({ report, words: { t } }) {
    const { totals: now, before } = report;
    const signed = (of, line) => (COST_LINES.includes(line) ? 0 - of[line] : of[line]);
    const row = (key, label) => ({
      id: key,
      line: label,
      amount: signed(now, key),
      ofRevenue: key === 'revenue' ? null : percentOf(now[key], now.revenue),
      ...(before && { before: signed(before.totals, key), change: signed(now, key) - signed(before.totals, key) }),
    });
    return {
      columns: [['line', 'text', { lead: true }], ['amount', 'money', { main: true }], ['ofRevenue', 'percent'], ...(before ? [['before', 'money'], ['change', 'money']] : [])],
      rows: LINES.map((line) => row(line, t(`dashboard.${line}`))),
      total: row('profit', t('dashboard.profit')),
    };
  },

  /** Every amount in the profit, plus and minus. They add up to the net profit. */
  ledger(ctx) {
    const { report } = ctx;
    return {
      columns: [
        ['date', 'date', { plain: true }],
        ['line', 'text', { plain: true }],
        ['record', 'text', { plain: true }],
        ['name', 'text', { lead: true }],
        ['details', 'text', { plain: true }],
        ['technician', 'text', { plain: true }],
        ['source', 'text', { plain: true }],
        ['amount', 'money', { main: true }],
      ],
      rows: entryRows(report.entries.filter((e) => !e.later), ctx),
      total: null,
    };
  },

  chart({ report, words: { t, lang } }) {
    const { unit, columns } = report.chart;
    return {
      ...(unit && { title: t(`reports.chart.${unit}`) }),
      columns: [[unit === 'day' ? 'date' : 'period', unit === 'day' ? 'date' : 'text', { lead: true }], ['jobs', 'count'], ['revenue', 'money'], ['costs', 'money'], ['profit', 'money', { main: true }]],
      rows: columns.map((c) => ({ id: c.key, date: c.key, period: periodName(c, unit, lang), jobs: c.jobs, revenue: c.revenue, costs: c.costs, profit: c.profit })),
      total: totals(columns, ['jobs', 'revenue', 'costs', 'profit']),
    };
  },

  services(ctx) {
    const { report, words } = ctx;
    const rows = [...jobRows(report.jobs.services, 'service', namesOf(ctx).service), ...outsideRows(report, 'service', words.t)];
    return { columns: jobGroupColumns('service'), bars: 'revenue', rows, total: totals(rows, ['jobs', 'revenue', 'parts', 'left']) };
  },

  jobs(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.jobs.list.map((j) => ({
      id: j.id,
      to: jobLink(j),
      job: jobNumber(j.number),
      date: j.doneOn,
      customer: names.customer(j.customerId),
      service: j.service ? names.service(j.service) : null,
      technician: j.technicianId ? names.person(j.technicianId) : null,
      price: j.charge,
      parts: j.parts,
      left: j.charge - j.parts,
    }));
    return {
      columns: [['job', 'text', { plain: true }], ['date', 'date', { plain: true }], ['customer', 'text', { lead: true }], ['service', 'text', { plain: true }], ['technician', 'text', { plain: true }], ['price', 'money', { main: true }], ['parts', 'money'], ['left', 'money']],
      rows,
      total: totals(rows, ['price', 'parts', 'left']),
    };
  },

  technicians(ctx) {
    const { report, books, words } = ctx;
    const names = namesOf(ctx);
    const people = jobRows(report.technicians, 'technician', names.technician).map((r) => ({ ...r, staff: books.staff.get(r.id) || null }));
    const rows = [...people, ...outsideRows(report, 'technician', words.t)];
    return { columns: jobGroupColumns('technician'), bars: 'revenue', rows, total: totals(rows, ['jobs', 'revenue', 'parts', 'left']) };
  },

  sources(ctx) {
    const { report, words } = ctx;
    const names = namesOf(ctx);
    const { direct, leads } = report;
    const rows = leads.sources.map((s) => ({ id: s.key ?? 'none', muted: s.key === null, source: names.source(s.key), leads: s.leads, won: s.won, spent: s.spent, perLead: s.perLead, jobs: s.jobs, revenue: s.revenue }));
    if (direct.invoices > 0) rows.push({ id: 'direct', muted: true, source: words.t('reports.none.job'), revenue: direct.revenue });
    return {
      columns: [['source', 'text', { lead: true }], ['leads', 'count'], ['won', 'count'], ['spent', 'money', { quiet: true }], ['perLead', 'money'], ['jobs', 'count'], ['revenue', 'money', { main: true }]],
      bars: 'revenue',
      rows,
      total: totals(rows, ['leads', 'won', 'spent', 'jobs', 'revenue']),
    };
  },

  lostReasons({ report, words: { t } }) {
    const rows = report.leads.lostReasons.map((r) => ({ id: r.key ?? 'none', muted: r.key === null, reason: r.key ? t(`lostReasons.${r.key}`) : t('reports.none.reason'), leads: r.count, share: r.share }));
    return { columns: [['reason', 'text', { lead: true }], ['leads', 'count', { main: true }], ['share', 'percent']], bars: 'leads', rows, total: rows.length > 1 ? totals(rows, ['leads']) : null };
  },

  customers(ctx) {
    const { report, books, words } = ctx;
    const names = namesOf(ctx);
    const { rows: customers } = report.customers;
    const rows = customers.map((c) => ({
      id: c.key,
      to: `/customers?customer=${c.key}`,
      customer: names.customer(c.key),
      area: books.customers.get(c.key)?.area || null,
      kind: words.t(c.isNew ? 'reports.customers.isNew' : 'reports.customers.cameBack'),
      kindTone: c.isNew ? 'green' : 'sky',
      jobs: c.jobs,
      sales: c.invoices,
      revenue: c.revenue,
    }));
    const withSales = customers.some((c) => c.invoices > 0);
    return {
      columns: [['customer', 'text', { lead: true }], ['area', 'text', { plain: true }], ['kind', 'text', { tag: true }], ['jobs', 'count'], ...(withSales ? [['sales', 'count', { quiet: true }]] : []), ['revenue', 'money', { main: true }]],
      rows,
      total: totals(rows, ['jobs', 'sales', 'revenue']),
    };
  },

  methods({ report, words }) {
    const rows = report.money.methods.map((m) => ({ id: m.key, method: words.method(m.key), payments: m.count, amount: m.amount, share: m.share }));
    return { columns: [['method', 'text', { lead: true }], ['payments', 'count'], ['amount', 'money', { main: true }], ['share', 'percent']], bars: 'amount', rows, total: totals(rows, ['payments', 'amount']) };
  },

  payments(ctx) {
    const { report, words } = ctx;
    const names = namesOf(ctx);
    const rows = report.money.payments.map((p) => ({ id: p.id, to: invoiceLink(p.invoice), date: p.paidOn, invoice: invoiceNumber(p.invoice.number), customer: names.billTo(p.invoice), method: words.method(p.method), amount: p.amount }));
    return {
      columns: [['date', 'date', { plain: true }], ['invoice', 'text', { plain: true }], ['customer', 'text', { lead: true }], ['method', 'text', { plain: true }], ['amount', 'money', { main: true }]],
      rows,
      total: totals(rows, ['amount']),
    };
  },

  owed(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.money.owed.rows.map(({ id, invoice, balance, daysLate }) => ({
      id,
      to: invoiceLink(invoice),
      invoice: invoiceNumber(invoice.number),
      customer: names.billTo(invoice),
      due: invoice.dueOn,
      late: daysLate || null,
      total: invoice.total,
      paid: invoice.paid,
      balance,
    }));
    return {
      columns: [['invoice', 'text', { plain: true }], ['customer', 'text', { lead: true }], ['due', 'date'], ['late', 'count'], ['total', 'money'], ['paid', 'money', { quiet: true }], ['balance', 'money', { main: true }]],
      rows,
      total: totals(rows, ['total', 'paid', 'balance']),
    };
  },

  toInvoice(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.money.toInvoice.rows.map((j) => ({ id: j.id, to: jobLink(j), job: jobNumber(j.number), date: j.doneOn, customer: names.customer(j.customerId), service: j.service ? names.service(j.service) : null, price: j.charge }));
    return {
      columns: [['job', 'text', { plain: true }], ['date', 'date', { plain: true }], ['customer', 'text', { lead: true }], ['service', 'text', { plain: true }], ['price', 'money', { main: true }]],
      rows,
      total: totals(rows, ['price']),
    };
  },

  vat({ report }) {
    const rows = report.money.vat.rows.map((v) => ({ id: String(v.key), rate: `${basisToString(v.key)}%`, invoices: v.count, subtotal: v.subtotal, vat: v.vat, total: v.total }));
    return {
      columns: [['rate', 'text', { lead: true }], ['invoices', 'count'], ['subtotal', 'money'], ['vat', 'money', { main: true }], ['total', 'money']],
      rows,
      total: totals(rows, ['invoices', 'subtotal', 'vat', 'total']),
    };
  },

  partsSold(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.parts.sold.rows.map((p) => ({ id: p.key, to: partLink(p.partId), part: names.part(p), quantity: p.qty, unit: p.unit, sold: p.amount, cost: p.cost, profit: p.profit }));
    return {
      columns: [['part', 'text', { lead: true }], ['quantity', 'qty'], ['sold', 'money', { main: true }], ['cost', 'money'], ['profit', 'money']],
      rows,
      total: totals(rows, ['sold', 'cost', 'profit']),
    };
  },

  partsUsed(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.parts.used.rows.map((p) => ({ id: p.key, to: partLink(p.partId), part: names.part(p), quantity: p.qty, unit: p.unit, inService: p.inService, takenOut: p.takenOut, cost: p.cost }));
    return {
      columns: [['part', 'text', { lead: true }], ['quantity', 'qty'], ['inService', 'money', { quiet: true }], ['takenOut', 'money', { quiet: true }], ['cost', 'money', { main: true }]],
      rows,
      total: totals(rows, ['inService', 'takenOut', 'cost']),
    };
  },

  stockBought(ctx) {
    const names = namesOf(ctx);
    const rows = ctx.report.parts.bought.rows.map((m) => ({ id: m.id, to: partLink(m.partId), date: m.day, part: names.part(m), quantity: m.qty, unit: m.unit, unitCost: m.unitCost, supplier: m.supplier || null, cost: m.cost }));
    return {
      columns: [['date', 'date', { plain: true }], ['part', 'text', { lead: true }], ['quantity', 'qty'], ['unitCost', 'money'], ['supplier', 'text', { plain: true }], ['cost', 'money', { main: true }]],
      rows,
      total: totals(rows, ['cost']),
    };
  },

  salaries(ctx) {
    const { report, books } = ctx;
    const names = namesOf(ctx);
    const rows = report.salaries.map((s) => ({ id: s.key, to: `/payroll?person=${s.key}`, staff: books.staff.get(s.key) || null, person: names.person(s.key), salary: s.salary, extra: s.extra, deduction: 0 - s.deduction, counted: s.counted, coming: s.coming }));
    const waiting = rows.some((r) => r.coming > 0);
    return {
      columns: [['person', 'text', { lead: true }], ['salary', 'money'], ['extra', 'money', { quiet: true }], ['deduction', 'money', { quiet: true }], ['counted', 'money', { main: true }], ...(waiting ? [['coming', 'money', { quiet: true }]] : [])],
      rows,
      total: totals(rows, ['salary', 'extra', 'deduction', 'counted', 'coming']),
    };
  },

  categories(ctx) {
    const { report } = ctx;
    const names = namesOf(ctx);
    const rows = report.expenses.categories.map((c) => ({ id: c.key, category: names.category(c.key), icon: c.key, expenses: c.count, amount: c.amount, share: c.share, coming: c.coming }));
    const waiting = rows.some((r) => r.coming > 0);
    return {
      columns: [['category', 'text', { lead: true }], ['expenses', 'count'], ['amount', 'money', { main: true }], ['share', 'percent'], ...(waiting ? [['coming', 'money', { quiet: true }]] : [])],
      bars: 'amount',
      rows,
      total: totals(rows, ['expenses', 'amount', 'coming']),
    };
  },

  expenses(ctx) {
    const { report, startDay } = ctx;
    const names = namesOf(ctx);
    const { list } = report.expenses;
    const rows = list.map((e) => ({
      id: e.id,
      to: linkOf({ type: 'expense', record: e }, startDay),
      date: e.spentOn,
      category: names.category(e.category),
      icon: e.category,
      paidTo: e.paidTo || null,
      note: e.note || null,
      amount: e.later ? 0 : e.amount,
      coming: e.later ? e.amount : 0,
    }));
    return {
      columns: [['date', 'date', { plain: true }], ['category', 'text', { lead: true }], ['paidTo', 'text', { plain: true }], ['note', 'text', { plain: true }], ['amount', 'money', { main: true }], ...(list.some((e) => e.later) ? [['coming', 'money', { quiet: true }]] : [])],
      rows,
      total: totals(rows, ['amount', 'coming']),
    };
  },

  /** How many records of each kind can make the report wrong. The page shows the records themselves. */
  checks({ report, words: { t } }) {
    const rows = report.checks.filter((c) => c.level !== 'detail').map((c) => ({ id: c.key, check: t(`reports.checks.${c.key}.title`), records: c.records.length }));
    return { columns: [['check', 'text', { lead: true }], ['records', 'count', { main: true }]], rows, total: null };
  },
};

/** Which texts a table has of its own (reports.tables in the translations). */
const TEXTS = {
  profit: ['title'],
  ledger: ['title', 'empty'],
  chart: ['title'],
  services: ['title', 'empty'],
  jobs: ['title', 'empty'],
  technicians: ['title', 'hint', 'empty'],
  sources: ['title', 'hint', 'empty'],
  lostReasons: ['title', 'empty'],
  customers: ['title', 'hint', 'empty'],
  methods: ['title', 'empty'],
  payments: ['title', 'empty'],
  owed: ['title', 'hint', 'empty'],
  toInvoice: ['title', 'hint', 'empty'],
  vat: ['title', 'hint', 'empty'],
  partsSold: ['title', 'empty'],
  partsUsed: ['title', 'hint', 'empty'],
  stockBought: ['title', 'hint', 'empty'],
  salaries: ['title', 'hint', 'empty'],
  categories: ['title', 'empty'],
  expenses: ['title', 'empty'],
  checks: ['title'],
};

const withLabels = (columns, t) => columns.map(([key, type, wishes]) => ({ key, type, label: t(`reports.columns.${key}`), ...wishes }));

/** One table of the report. id: see SECTIONS, and "ledger" for every amount behind the profit. */
export function makeTable(id, ctx) {
  const { t, lang } = ctx.words;
  const { columns, ...made } = MAKERS[id](ctx);
  const date = showValue('date', ctx.report.today, { lang }); // for the lists that are as of today
  const texts = Object.fromEntries(TEXTS[id].map((part) => [part, t(`reports.tables.${id}.${part}`, { date })]));
  return { id, hint: null, empty: null, bars: null, ...texts, ...made, columns: withLabels(columns, t) };
}

/** The records behind one line of the profit table. counted: they are in the profit. Otherwise still to come. */
export function lineTable(line, entries, ctx, { counted = true } = {}) {
  const { t } = ctx.words;
  const rows = entryRows(entries, ctx);
  return {
    id: line,
    title: t(`dashboard.${line}`),
    hint: null,
    empty: t(counted ? `reports.lines.${line}` : 'reports.lines.nothing'),
    columns: withLabels(entryColumns, t),
    rows,
    total: totals(rows, ['amount']),
  };
}

/** The records of one check (see findProblems in reports.js), so they can be opened and put right. */
export function checkTable({ key, records }, ctx) {
  const { t } = ctx.words;
  const names = namesOf(ctx);
  const job = (j) => ({ id: j.id, to: jobLink(j), job: jobNumber(j.number), date: j.doneOn || j.scheduledOn, customer: names.customer(j.customerId), service: j.service ? names.service(j.service) : null, technician: j.technicianId ? names.person(j.technicianId) : null, price: j.charge, parts: j.parts });
  const jobColumns = (...more) => [['job', 'text', { plain: true }], ['date', 'date', { plain: true }], ['customer', 'text', { lead: true }], ...more];
  const service = ['service', 'text', { plain: true }];
  const technician = ['technician', 'text', { plain: true }];
  const price = ['price', 'money', { main: true }];

  const kinds = {
    noPrice: [jobColumns(service, technician), job],
    notDone: [jobColumns(service, technician, price), job],
    futureDone: [jobColumns(service, technician, price), job],
    belowCost: [jobColumns(service, price, ['parts', 'money']), job],
    noTechnician: [jobColumns(service, price), job],
    noService: [jobColumns(technician, price), job],
    noSource: [jobColumns(service, price), job],
    noPartCost: [
      [['part', 'text', { lead: true }], ['quantity', 'qty', { main: true }], ['record', 'text', { plain: true }], ['date', 'date', { plain: true }]],
      (l) => ({ id: l.id, to: l.record ? recordLink(l.record) : partLink(l.partId), part: names.part(l), quantity: l.qty, unit: l.unit, record: l.record ? recordNumber(l.record) : t('reports.records.stockOut'), date: l.day }),
    ],
    notOnPayroll: [
      [['technician', 'text', { lead: true }], ['jobs', 'count', { main: true }]],
      (p) => ({ id: p.id, to: `/payroll?person=${p.id}`, staff: ctx.books.staff.get(p.id) || null, technician: names.person(p.id), jobs: p.jobs }),
    ],
    notCounted: [
      [['invoice', 'text', { plain: true }], ['date', 'date', { plain: true }], ['customer', 'text', { lead: true }], ['subtotal', 'money', { main: true }]],
      (i) => ({ id: i.id, to: invoiceLink(i), invoice: invoiceNumber(i.number), date: i.issuedOn, customer: names.billTo(i), subtotal: i.subtotal }),
    ],
    marketingNoSource: [
      [['date', 'date', { plain: true }], ['paidTo', 'text', { lead: true }], ['note', 'text', { plain: true }], ['amount', 'money', { main: true }]],
      (e) => ({ id: e.id, to: linkOf({ type: 'expense', record: e }, ctx.startDay), date: e.spentOn, paidTo: e.paidTo || names.category(e.category), note: e.note || null, amount: e.amount }),
    ],
  };
  const [columns, row] = kinds[key];
  return { id: key, title: t(`reports.checks.${key}.title`), hint: t(`reports.checks.${key}.text`), empty: null, columns: withLabels(columns, t), rows: records.map(row), total: null };
}

// ---------- Values for people, and for files ----------

const LOCALES = { en: 'en-GB', ar: 'ar-KW-u-nu-latn' };
const minus = (text) => text.replace('-', '−');

/** A value the way people read it, or null for nothing. unit: the short name of the unit of a quantity. */
export function showValue(type, value, { lang, currency, unit = '' }) {
  if (value === null || value === undefined || value === '') return null;
  if (type === 'money') return minus(formatAmount(value, currency, lang));
  if (type === 'date') return formatDateKey(value, lang, { day: 'numeric', month: 'short', year: 'numeric' });
  if (type === 'count') return new Intl.NumberFormat(LOCALES[lang]).format(value);
  if (type === 'percent') return minus(`${new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: 1 }).format(value)}%`);
  if (type === 'qty') return [formatQty(value, lang), unit].filter(Boolean).join(' ');
  return String(value);
}

const FILE_TYPES = { qty: 'number' };
/** A value for a file: plain, the same in every language, so a program can calculate with it. */
function fileValue(type, value, currency) {
  if (value === null || value === undefined || value === '') return null;
  if (type === 'money') return toDecimalString(value, currency);
  return type === 'qty' ? hundredthsToString(value) : value;
}

const fileRow = (table, row, currency) => row && Object.fromEntries(table.columns.map((c) => [c.key, fileValue(c.type, row[c.key], currency)]));
const heading = (column, currency) => (column.type === 'money' ? `${column.label} (${currency})` : column.label);
/** The column for the word "Total": always the first one. It is never one that has a total itself. */
export function totalPlace(table) {
  return table.id === 'profit' ? null : table.columns[0].key; // the last line of the profit has a name of its own
}

/** Whether the words of a column stay on one line: a date, a number like "J-0012" or a short label like "Came back". */
export const staysWhole = (column) => column.type === 'date' || Boolean(column.tag) || ['job', 'invoice'].includes(column.key);

/** A table as one sheet of an Excel file (see xlsx.js). lines: what stands above it. */
export function tableSheet(table, { currency, lines, t }) {
  const place = totalPlace(table);
  const total = fileRow(table, table.total, currency);
  return {
    name: table.title,
    heading: [...lines, ...(table.hint ? [table.hint] : [])],
    columns: table.columns.map((c) => ({ key: c.key, type: FILE_TYPES[c.type] || c.type, label: heading(c, currency) })),
    rows: table.rows.map((row) => fileRow(table, row, currency)),
    total: total && table.rows.length > 0 ? { ...total, ...(place && { [place]: t('reports.total') }) } : null,
  };
}

/** A table as the lines of a CSV file (see csv.js). There is no total: a program that adds up the lines would count it twice. */
export function tableCsv(table, { currency }) {
  const cell = (c, value) => (value === null || c.type === 'text' || c.type === 'date' ? value : { number: String(value) });
  return [
    table.columns.map((c) => heading(c, currency)),
    ...table.rows.map((row) => {
      const plainRow = fileRow(table, row, currency);
      return table.columns.map((c) => cell(c, plainRow[c.key]));
    }),
  ];
}

/** The dates of a report in words: "1 Dec – 31 Dec 2026", or one day. */
export function datesText({ from, to }, lang) {
  if (from === to) return formatDateKey(from, lang, { day: 'numeric', month: 'long', year: 'numeric' });
  return formatSpan({ first: from, last: to }, lang);
}

/** A file name in plain letters, so it works on every computer: "profit-report-2026-12-01-to-2026-12-31". */
export function fileName(id, { from, to, today }) {
  const names = {
    report: 'profit-report',
    chart: 'profit-over-time',
    services: 'jobs-by-service',
    technicians: 'jobs-by-technician',
    sources: 'leads-by-source',
    lostReasons: 'lost-leads',
    methods: 'payments-by-method',
    owed: 'unpaid-invoices',
    toInvoice: 'jobs-without-invoice',
    partsSold: 'parts-sold',
    partsUsed: 'parts-used',
    stockBought: 'stock-bought',
    categories: 'expenses-by-category',
    otherExpenses: 'other-expenses',
  };
  const name = names[id] || id;
  if (AS_OF_TODAY.includes(id)) return `${name}-${today}`;
  return from === to ? `${name}-${from}` : `${name}-${from}-to-${to}`;
}

// ---------- The numbers in the tiles ----------

/**
 * The few numbers at the top of a section: [{ key, type, value, of, count, today }].
 * of and count: what the number is made of ("Invoices: 3"). today: it is as of today, whatever the dates are.
 */
export function sectionFacts(section, report) {
  const { totals: sums, jobs, leads, customers, money, parts } = report;
  const cash = (key, value, more) => ({ key, type: 'money', value, ...more });
  const number = (key, value) => ({ key, type: 'count', value });
  switch (section) {
    case 'jobs':
      return [number('jobs', jobs.jobs), cash('average', jobs.average), cash('jobParts', jobs.parts), cash('left', jobs.left)];
    case 'leads':
      return [number('created', leads.created), number('won', leads.won), number('lost', leads.lost), { key: 'winRate', type: 'percent', value: leads.winRate }];
    case 'customers':
      return [number('customers', customers.count), number('isNew', customers.isNew), number('cameBack', customers.cameBack), cash('perCustomer', customers.average)];
    case 'money':
      return [
        cash('received', money.received, { of: 'payments', count: money.payments.length }),
        cash('owed', money.owed.amount, { of: 'invoices', count: money.owed.rows.length, today: true }),
        cash('late', money.owed.late, { of: 'invoices', count: money.owed.lateCount, today: true }),
        cash('toInvoice', money.toInvoice.amount, { of: 'jobs', count: money.toInvoice.rows.length, today: true }),
      ];
    case 'parts':
      return [cash('sold', parts.sold.amount), cash('soldCost', parts.sold.cost), cash('partsProfit', parts.sold.profit), cash('bought', parts.bought.cost)];
    case 'costs':
      return [...LATER_LINES.map((line) => cash(line, sums[line])), cash('coming', sums.coming)];
    default:
      return [];
  }
}

/** The name of one of those numbers in the translations. The lines of the profit have the names of the Dashboard. */
export const factName = (key) => (LATER_LINES.includes(key) ? `dashboard.${key}` : `reports.facts.${key}`);
