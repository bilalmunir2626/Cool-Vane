// The numbers behind the Reports page, for any two dates.
//
// Nothing here is ever saved. Every number is worked out from the company's own records each time, so changing
// an old job, salary or expense puts every report right again by itself.
//
// The rules are the ones of the Dashboard (see profit.js), so one whole month has the same profit in both:
//
//   profit = revenue - parts - salaries - marketing - other expenses
//
//   revenue        Done jobs on the day they were done, and invoices made without a job on their date
//   parts          parts on Done jobs, parts sold on invoices without a job, stock taken out without a job
//   payroll        each salary on the day it comes off (see payroll.js)
//   marketing      expenses in the Marketing category, on their date (see expenses.js)
//   otherExpenses  every other expense, on its date
//
// A salary or an expense whose day has not arrived yet is "still to come": shown apart, not in the profit.
//
// All the amounts behind a report are the entries of one list, the ledger. The profit table, the chart, the
// records behind a line and the downloaded file are all made from that list, so they can never disagree.
//
// All money is in whole minor units (fils, halalas, cents), so totals never drift.
import { CATEGORIES, MARKETING, buildExpenses } from './expenses.js';
import { PAYMENT_METHODS, daysBetween, invoiceMoney, vatBasis } from './invoices.js';
import { jobMoney } from './jobs.js';
import { LOST_REASONS, SERVICES, SOURCES, normalizeText } from './leads.js';
import { monthlyProfit, sumMinor, toMinor } from './money.js';
import { addMonths, monthOf } from './months.js';
import { qtyFromDb } from './parts.js';
import { buildPeople, firstMonthOf, personMonth, termsIn } from './payroll.js';
import { chartColumns, periodBefore } from './periods.js';
import { dayRange } from './time.js';

/** The lines of the profit table, in order: what comes in, then what goes out. */
export const LINES = ['revenue', 'parts', 'payroll', 'marketing', 'otherExpenses'];
export const COST_LINES = LINES.slice(1);
/** The lines that can still have something to come. */
export const LATER_LINES = ['payroll', 'marketing', 'otherExpenses'];

const compare = (a, b) => (a < b ? -1 : Number(a > b));
const inside = (day, { from, to }) => day >= from && day <= to;
const newest = (list) => [...list].reverse();

/** A part of a whole in percent with one decimal (12.5), or null when there is no whole. */
export function percentOf(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

// ---------- The records, ready to use ----------

/**
 * Turns the rows of the database into numbers, once each time they are read.
 * Every report is made from this, whatever its dates are. See reportsApi.js for the rows.
 */
export function buildBooks(raw, currency) {
  const money = (value) => toMinor(value ?? 0, currency) ?? 0;
  const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
  const oldestFirst = (key) => (a, b) => compare(a[key], b[key]) || compare(a.number, b.number);

  const jobs = raw.jobs.map((j) => {
    const { charge, parts } = jobMoney(j, currency);
    return {
      id: j.id,
      number: j.number,
      customerId: j.customer_id,
      technicianId: j.technician_id || null,
      service: j.service || null,
      source: j.source || null,
      scheduledOn: j.scheduled_on || null,
      doneOn: j.status === 'completed' ? j.done_on : null,
      charge,
      parts,
    };
  });
  const invoices = raw.invoices.map((i) => ({
    id: i.id,
    number: i.number,
    jobId: i.job_id || null,
    customerId: i.customer_id,
    billName: i.bill_name || '',
    status: i.status,
    issuedOn: i.issued_on,
    dueOn: i.due_on,
    counts: i.counts_in_profit !== false,
    vatBasis: vatBasis(i.vat_rate ?? 0) ?? 0,
    parts: money(i.parts_cost),
    ...invoiceMoney(i, currency),
  }));
  const jobById = byId(jobs);
  const invoiceById = byId(invoices);
  const partById = byId(raw.parts);

  const done = jobs.filter((j) => j.doneOn).sort(oldestFirst('doneOn'));
  // An invoice without a job is a sale of its own. An invoice made from a job is not: the job already is.
  const direct = invoices.filter((i) => !i.jobId && i.status === 'issued').sort(oldestFirst('issuedOn'));
  const invoiced = new Set(invoices.filter((i) => i.jobId && i.status === 'issued').map((i) => i.jobId));

  // The first day each customer bought something: it tells who is new and who came back.
  const firstDay = new Map();
  for (const [customer, day] of [...done.map((j) => [j.customerId, j.doneOn]), ...direct.map((i) => [i.customerId, i.issuedOn])]) {
    if (!firstDay.has(customer) || day < firstDay.get(customer)) firstDay.set(customer, day);
  }

  // One line of a job or an invoice that is a part, or stock taken out without a job.
  // sold: what the customer paid for it. null: it has no price of its own.
  const partLine = (type, record, row, { name, sold, cost }) => {
    const part = partById.get(row.part_id);
    return {
      key: `${type}:${row.id}`,
      type,
      record,
      // The same part under one name, also when it was typed by hand each time.
      part: row.part_id || `name:${normalizeText(name)}`,
      partId: row.part_id || null,
      name: part?.name || name || '',
      unit: part?.unit || null,
      qty: Math.abs(qtyFromDb(row.quantity)),
      sold: sold === null || sold === undefined ? null : money(sold),
      cost: money(cost),
    };
  };
  const moves = raw.moves
    .map((m) => ({ id: m.id, kind: m.kind, day: m.moved_on, supplier: m.supplier || '', note: m.note || '', unitCost: money(m.unit_cost), row: m }))
    .map(({ row, ...m }) => ({ ...m, ...partLine('move', null, row, { name: '', sold: null, cost: row.cost }) }))
    .sort((a, b) => compare(a.day, b.day) || compare(a.id, b.id));

  return {
    currency,
    done,
    open: jobs.filter((j) => !j.doneOn && j.scheduledOn).sort(oldestFirst('scheduledOn')),
    toInvoice: done.filter((j) => !invoiced.has(j.id)),
    invoices,
    direct,
    sales: direct.filter((i) => i.counts),
    payments: raw.invoices
      .flatMap((i) => (i.payments || []).map((p) => ({ id: p.id, invoice: invoiceById.get(i.id), amount: money(p.amount), paidOn: p.paid_on, method: p.method })))
      .sort((a, b) => compare(a.paidOn, b.paidOn) || compare(a.invoice.number, b.invoice.number) || compare(a.id, b.id)),
    partLines: [
      ...raw.jobParts
        .filter((p) => jobById.get(p.job_id)?.doneOn)
        .map((p) => partLine('job', jobById.get(p.job_id), p, { name: p.name, sold: p.unit_price === null || p.unit_price === undefined ? null : p.price_total, cost: p.total_cost })),
      ...raw.invoiceParts
        .filter((l) => invoiceById.has(l.invoice_id))
        .map((l) => partLine('invoice', invoiceById.get(l.invoice_id), l, { name: l.description, sold: l.line_total, cost: l.cost_total })),
    ],
    outs: moves.filter((m) => m.kind === 'out'),
    bought: moves.filter((m) => m.kind === 'in'),
    people: buildPeople(raw.payroll, currency),
    expenses: buildExpenses(raw.expenses, currency),
    leads: raw.leads.map((l) => ({
      id: l.id,
      source: l.source || null,
      stage: l.stage,
      lostReason: l.lost_reason || null,
      createdAt: new Date(l.created_at).getTime(),
      closedAt: l.closed_at ? new Date(l.closed_at).getTime() : null,
    })),
    customers: byId(raw.customers),
    staff: byId(raw.staff),
    firstDay,
  };
}

/** Is there anything at all to report about? */
export const hasRecords = (books) => ['done', 'open', 'direct', 'outs', 'bought', 'payments', 'people', 'expenses', 'leads'].some((key) => books[key].length > 0);

// ---------- The ledger ----------

const ORDER = ['job', 'invoice', 'jobParts', 'invoiceParts', 'stockOut', 'salary', 'expense'];

/** Every salary that comes off in the company months these dates touch, also those on a day outside them. */
function salaryLines(books, { from, to }, { startDay, today }) {
  const lines = [];
  const last = monthOf(to, startDay);
  for (const person of books.people) {
    const first = firstMonthOf(person);
    const start = monthOf(from, startDay);
    for (let month = first > start ? first : start; month <= last; month = addMonths(month, 1)) {
      const line = personMonth(person, month, { startDay, today });
      if (line) lines.push(line);
    }
  }
  return lines;
}

/**
 * Every amount of these dates, oldest first: { key, line, type, day, amount, later, record }.
 * amount: above zero for revenue, below zero for a cost, so all of them together are the profit.
 * later: its day has not arrived yet, so it is not in the profit. record: the job, invoice, salary and so on.
 */
export function ledgerBetween(books, range, { startDay = 1, today }) {
  const entries = [];
  const add = (type, line, day, amount, record, later = false) =>
    entries.push({ key: `${type}:${record.key ?? record.id}`, type, line, day, amount: line === 'revenue' ? amount : 0 - amount, later, record });

  for (const job of books.done) {
    if (!inside(job.doneOn, range)) continue;
    add('job', 'revenue', job.doneOn, job.charge, job);
    if (job.parts > 0) add('jobParts', 'parts', job.doneOn, job.parts, job);
  }
  for (const invoice of books.sales) {
    if (!inside(invoice.issuedOn, range)) continue;
    add('invoice', 'revenue', invoice.issuedOn, invoice.subtotal, invoice);
    if (invoice.parts > 0) add('invoiceParts', 'parts', invoice.issuedOn, invoice.parts, invoice);
  }
  for (const move of books.outs) {
    if (inside(move.day, range) && move.cost > 0) add('stockOut', 'parts', move.day, move.cost, move);
  }
  for (const salary of salaryLines(books, range, { startDay, today })) {
    if (inside(salary.off, range)) add('salary', 'payroll', salary.off, salary.cost, salary, !salary.counted);
  }
  for (const expense of books.expenses) {
    if (inside(expense.spentOn, range)) add('expense', expense.category === MARKETING ? 'marketing' : 'otherExpenses', expense.spentOn, expense.amount, expense, expense.spentOn > today);
  }
  return entries.sort((a, b) => compare(a.day, b.day) || ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || compare(a.record.number ?? 0, b.record.number ?? 0) || compare(a.key, b.key));
}

/**
 * The lines of the profit table, the costs together, the profit, and
 *   later   what is still to come off, per line: { coming, nextOn, lastOn }, and coming for all of them
 *   after   the profit when all of that has come off
 *   jobs    how many jobs were done
 */
export function sumLedger(entries) {
  const lines = Object.fromEntries(LINES.map((line) => [line, 0]));
  const later = Object.fromEntries(LATER_LINES.map((line) => [line, { coming: 0, nextOn: null, lastOn: null }]));
  for (const e of entries) {
    if (!e.later) lines[e.line] += e.line === 'revenue' ? e.amount : 0 - e.amount;
    else if (e.amount !== 0) {
      const l = later[e.line];
      l.coming -= e.amount;
      if (!l.nextOn || e.day < l.nextOn) l.nextOn = e.day;
      if (!l.lastOn || e.day > l.lastOn) l.lastOn = e.day;
    }
  }
  const profit = monthlyProfit(lines);
  const coming = sumMinor(LATER_LINES.map((line) => later[line].coming));
  return {
    ...lines,
    costs: sumMinor(COST_LINES.map((line) => lines[line])),
    profit,
    later,
    coming,
    after: profit - coming,
    jobs: entries.filter((e) => e.type === 'job').length,
  };
}

/** The entries behind one line of the profit table, newest first: the ones in it, and the ones still to come. */
export function entriesOf(entries, line) {
  const own = newest(entries.filter((e) => e.line === line));
  return { counted: own.filter((e) => !e.later), later: own.filter((e) => e.later && e.amount !== 0).reverse() };
}

/** Compared with the period before: { diff, percent }. percent is null when a percentage would say nothing. */
export function changeFrom(now, before) {
  const diff = now - before;
  // From a loss to a profit, or from nothing, there is no sensible percentage.
  return { diff, percent: before > 0 && now >= 0 ? Math.round((diff / before) * 100) : null };
}

/** What each column of the chart holds: { key, from, to, revenue, costs, profit, jobs }. */
export function chartData(entries, { unit, columns }, startDay = 1) {
  const data = columns.map((c) => ({ ...c, revenue: 0, costs: 0, profit: 0, jobs: 0 }));
  const byKey = new Map(data.map((c) => [c.key, c]));
  for (const e of unit ? entries : []) {
    if (e.later) continue;
    const month = unit === 'day' ? null : monthOf(e.day, startDay);
    const column = byKey.get(unit === 'day' ? e.day : unit === 'month' ? month : month.slice(0, 4));
    if (e.line === 'revenue') column.revenue += e.amount;
    else column.costs -= e.amount;
    column.profit += e.amount;
    if (e.type === 'job') column.jobs += 1;
  }
  return data;
}

// ---------- The sections ----------

const total = (rows, key) => sumMinor(rows.map((r) => r[key]));

function groupsOf(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (groups.has(key)) groups.get(key).push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/** Biggest first. The built-in order decides between equals, and the row without a name (key null) is always the last. */
function ranked(rows, keys, builtIn = []) {
  const place = (row) => (builtIn.includes(row.key) ? builtIn.indexOf(row.key) : builtIn.length);
  return [...rows].sort((a, b) => {
    if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
    for (const key of keys) if (a[key] !== b[key]) return b[key] - a[key];
    return place(a) - place(b) || compare(a.key, b.key);
  });
}

function jobSums(jobs) {
  const revenue = total(jobs, 'charge');
  const parts = total(jobs, 'parts');
  return { jobs: jobs.length, revenue, parts, left: revenue - parts, average: jobs.length ? Math.round(revenue / jobs.length) : null };
}

const splitJobs = (jobs, keyOf, builtIn) => ranked([...groupsOf(jobs, keyOf)].map(([key, own]) => ({ key, ...jobSums(own) })), ['revenue', 'jobs'], builtIn);

/** Invoices without a job. They have no service, technician or source, so they are one line of their own everywhere. */
function saleSums(sales) {
  const revenue = total(sales, 'subtotal');
  const parts = total(sales, 'parts');
  return { invoices: sales.length, revenue, parts, left: revenue - parts };
}

/** Where customers came from: leads, what was spent to get them, and the jobs from each source. */
function leadsReport(books, jobs, marketing, range, timeZone) {
  const { start, end } = dayRange(range.from, range.to, timeZone);
  const then = (moment) => moment !== null && moment >= start.getTime() && moment < end.getTime();
  const created = books.leads.filter((l) => then(l.createdAt));
  const closed = books.leads.filter((l) => then(l.closedAt));
  const won = closed.filter((l) => l.stage === 'won');
  const lost = closed.filter((l) => l.stage === 'lost');

  const sourceOf = (row) => row.source;
  const [leadsBy, wonBy, spentBy, jobsBy] = [created, won, marketing, jobs].map((rows) => groupsOf(rows, sourceOf));
  const keys = new Set([leadsBy, wonBy, spentBy, jobsBy].flatMap((m) => [...m.keys()]));
  const sources = [...keys].map((key) => {
    const leads = leadsBy.get(key)?.length || 0;
    const spent = total(spentBy.get(key) || [], 'amount');
    const { jobs: count, revenue } = jobSums(jobsBy.get(key) || []);
    return { key, leads, won: wonBy.get(key)?.length || 0, spent, perLead: leads && spent ? Math.round(spent / leads) : null, jobs: count, revenue };
  });
  return {
    created: created.length,
    won: won.length,
    lost: lost.length,
    winRate: percentOf(won.length, won.length + lost.length),
    sources: ranked(sources, ['revenue', 'leads', 'spent'], SOURCES),
    lostReasons: ranked(
      [...groupsOf(lost, (l) => l.lostReason)].map(([key, own]) => ({ key, count: own.length, share: percentOf(own.length, lost.length) })),
      ['count'],
      LOST_REASONS,
    ),
  };
}

/** Everyone who bought something in these dates, the best customer first. */
function customersReport(books, jobs, sales, { from }) {
  const revenue = total(jobs, 'charge') + total(sales, 'subtotal');
  const jobsBy = groupsOf(jobs, (j) => j.customerId);
  const salesBy = groupsOf(sales, (i) => i.customerId);
  const rows = [...new Set([...jobsBy.keys(), ...salesBy.keys()])].map((key) => {
    const own = jobsBy.get(key) || [];
    const bought = salesBy.get(key) || [];
    return {
      key,
      jobs: own.length,
      invoices: bought.length,
      revenue: total(own, 'charge') + total(bought, 'subtotal'),
      isNew: books.firstDay.get(key) >= from,
    };
  });
  const isNew = rows.filter((r) => r.isNew).length;
  return { rows: ranked(rows, ['revenue', 'jobs']), count: rows.length, isNew, cameBack: rows.length - isNew, average: rows.length ? Math.round(revenue / rows.length) : null };
}

/** How late an invoice is, in groups. until: the most days late in that group. */
export const AGES = [
  { key: 'notDue', until: 0 },
  { key: 'upTo30', until: 30 },
  { key: 'upTo60', until: 60 },
  { key: 'over60', until: Infinity },
];

/** Payments of these dates. What is owed and what has no invoice yet is always as of today. */
function moneyReport(books, range, today) {
  const payments = books.payments.filter((p) => inside(p.paidOn, range));
  const received = total(payments, 'amount');
  const owed = books.invoices
    .filter((i) => i.balance > 0)
    .map((invoice) => ({ id: invoice.id, invoice, balance: invoice.balance, daysLate: invoice.dueOn ? Math.max(0, daysBetween(invoice.dueOn, today)) : 0 }))
    .sort((a, b) => compare(a.invoice.dueOn, b.invoice.dueOn) || compare(a.invoice.number, b.invoice.number));
  const late = owed.filter((o) => o.daysLate > 0);
  const ages = AGES.map(({ key, until }, i) => {
    const own = owed.filter((o) => o.daysLate <= until && (i === 0 || o.daysLate > AGES[i - 1].until));
    return { key, count: own.length, amount: total(own, 'balance') };
  });
  const issued = books.invoices.filter((i) => i.status === 'issued' && inside(i.issuedOn, range));
  return {
    received,
    payments: newest(payments),
    methods: ranked(
      [...groupsOf(payments, (p) => p.method)].map(([key, own]) => ({ key, count: own.length, amount: total(own, 'amount'), share: percentOf(total(own, 'amount'), received) })),
      ['amount'],
      PAYMENT_METHODS,
    ),
    owed: { rows: owed, amount: total(owed, 'balance'), late: total(late, 'balance'), lateCount: late.length, ages },
    toInvoice: { rows: books.toInvoice, amount: total(books.toInvoice, 'charge') },
    // VAT belongs to the day of the invoice, also for invoices made from a job.
    vat: {
      amount: total(issued, 'vat'),
      rows: [...groupsOf(issued, (i) => i.vatBasis)]
        .map(([key, own]) => ({ key, count: own.length, subtotal: total(own, 'subtotal'), vat: total(own, 'vat'), total: total(own, 'total') }))
        .sort((a, b) => b.key - a.key),
    },
  };
}

/** The same part on many jobs is one row. */
function partRows(lines, sums, keys) {
  return ranked(
    [...groupsOf(lines, (l) => l.part)].map(([key, own]) => ({ key, partId: own[0].partId, name: own[0].name, unit: own[0].unit, ...sums(own) })),
    keys,
  );
}

/**
 * sold: parts with a price of their own. used: parts inside the service price, and stock taken out without a job.
 * The cost of both together is the Parts line of the profit table.
 * bought: new stock. It lowers the profit only when it is used or sold.
 */
function partsReport(books, jobs, sales, range) {
  const records = new Set([...jobs, ...sales]);
  const lines = books.partLines.filter((l) => records.has(l.record));
  const outs = books.outs.filter((m) => inside(m.day, range));
  const priced = lines.filter((l) => l.sold !== null);
  const inService = lines.filter((l) => l.sold === null);
  const bought = books.bought.filter((m) => inside(m.day, range));
  const amount = total(priced, 'sold');
  const cost = total(priced, 'cost');
  return {
    sold: {
      amount,
      cost,
      profit: amount - cost,
      rows: partRows(priced, (own) => ({ qty: total(own, 'qty'), amount: total(own, 'sold'), cost: total(own, 'cost'), profit: total(own, 'sold') - total(own, 'cost') }), ['amount', 'profit']),
    },
    used: {
      inService: total(inService, 'cost'),
      takenOut: total(outs, 'cost'),
      cost: total(inService, 'cost') + total(outs, 'cost'),
      rows: partRows(
        [...inService, ...outs],
        (own) => ({ qty: total(own, 'qty'), inService: total(own.filter((l) => l.type !== 'move'), 'cost'), takenOut: total(own.filter((l) => l.type === 'move'), 'cost'), cost: total(own, 'cost') }),
        ['cost', 'qty'],
      ),
    },
    bought: { cost: total(bought, 'cost'), rows: newest(bought) },
  };
}

/** What each person cost. salary + extra - deduction = counted + coming. */
function salariesReport(entries) {
  const salaries = entries.filter((e) => e.type === 'salary').map((e) => ({ ...e.record, extra: e.record.bonus + e.record.overtime }));
  return ranked(
    [...groupsOf(salaries, (s) => s.personId)].map(([key, own]) => ({
      key,
      months: own.length,
      salary: total(own, 'salary'),
      extra: total(own, 'extra'),
      deduction: total(own, 'deduction'),
      cost: total(own, 'cost'),
      counted: total(own.filter((s) => s.counted), 'cost'),
      coming: total(own.filter((s) => !s.counted), 'cost'),
    })),
    ['cost'],
  );
}

/** What each category cost, Marketing too. */
function expensesReport(entries) {
  const own = entries.filter((e) => e.type === 'expense').map((e) => ({ ...e.record, later: e.later }));
  const counted = total(own.filter((e) => !e.later), 'amount');
  const categories = [...groupsOf(own, (e) => e.category)].map(([key, rows]) => {
    const amount = total(rows.filter((e) => !e.later), 'amount');
    return { key, count: rows.length, amount, coming: total(rows, 'amount') - amount, share: percentOf(amount, counted) };
  });
  return { categories: ranked(categories, ['amount', 'coming'], CATEGORIES), list: newest(own), counted, coming: total(own, 'amount') - counted };
}

/**
 * Salaries of the months these dates touch that come off on a day outside the dates, one row for each month:
 * [{ month, amount, nextOn, lastOn }]. Someone who looks at 1 to 15 December should know that December's
 * salaries come off on the 25th.
 */
function salariesOutside(books, range, ctx) {
  const lines = salaryLines(books, range, ctx).filter((s) => !inside(s.off, range) && s.cost > 0);
  return [...groupsOf(lines, (s) => s.month)]
    .map(([month, own]) => {
      const days = own.map((s) => s.off).sort();
      return { month, amount: total(own, 'cost'), nextOn: days[0], lastOn: days[days.length - 1] };
    })
    .sort((a, b) => compare(a.month, b.month));
}

/**
 * Records that can make the report wrong or less exact: [{ key, level, records }], only those that were found.
 *   wrong   the numbers above are probably not right yet
 *   look    can be right, but worth a look
 *   detail  the profit is right, but this can't be split by technician, service or source
 */
function findProblems(books, { jobs, sales, entries }, range, { startDay, today }) {
  const records = new Set([...jobs, ...sales]);
  const months = [];
  for (let m = monthOf(range.from, startDay); m <= monthOf(range.to, startDay); m = addMonths(m, 1)) months.push(m);
  const paid = new Set(books.people.filter((p) => months.some((m) => termsIn(p, m))).map((p) => p.id));
  const workers = groupsOf(jobs.filter((j) => j.technicianId && !paid.has(j.technicianId)), (j) => j.technicianId);

  const found = {
    noPrice: ['wrong', newest(jobs.filter((j) => j.charge === 0))],
    notDone: ['wrong', newest(books.open.filter((j) => inside(j.scheduledOn, range) && j.scheduledOn < today))],
    futureDone: ['wrong', newest(jobs.filter((j) => j.doneOn > today))],
    noPartCost: [
      'wrong',
      newest([
        ...books.partLines.filter((l) => l.cost === 0 && records.has(l.record)).map((l) => ({ ...l, id: l.key, day: l.record.doneOn || l.record.issuedOn })),
        ...books.outs.filter((m) => m.cost === 0 && inside(m.day, range)),
      ].sort((a, b) => compare(a.day, b.day))),
    ],
    notOnPayroll: ['look', [...workers].map(([id, own]) => ({ id, jobs: own.length })).sort((a, b) => b.jobs - a.jobs || compare(a.id, b.id))],
    belowCost: ['look', newest(jobs.filter((j) => j.charge > 0 && j.parts > j.charge))],
    notCounted: ['look', newest(books.direct.filter((i) => !i.counts && inside(i.issuedOn, range)))],
    noTechnician: ['detail', newest(jobs.filter((j) => !j.technicianId))],
    noService: ['detail', newest(jobs.filter((j) => !j.service))],
    noSource: ['detail', newest(jobs.filter((j) => !j.source))],
    marketingNoSource: ['detail', newest(entries.filter((e) => e.line === 'marketing' && !e.record.source).map((e) => e.record))],
  };
  return Object.entries(found)
    .filter(([, [, list]]) => list.length > 0)
    .map(([key, [level, list]]) => ({ key, level, records: list }));
}

/**
 * The whole report for these dates (both included). Everything the page shows and every download is made from it.
 * today, startDay and timeZone are the company's own.
 */
export function buildReport(books, { from, to }, { startDay = 1, today, timeZone }) {
  const range = { from, to };
  const ctx = { startDay, today };
  const entries = ledgerBetween(books, range, ctx);
  const jobs = books.done.filter((j) => inside(j.doneOn, range));
  const sales = books.sales.filter((i) => inside(i.issuedOn, range));
  const marketing = entries.filter((e) => e.line === 'marketing' && !e.later).map((e) => e.record);
  const before = periodBefore(range, ctx);
  const past = before ? ledgerBetween(books, before, ctx) : [];
  const columns = chartColumns(range, startDay);

  return {
    from,
    to,
    today,
    entries,
    totals: sumLedger(entries),
    // Nothing to compare with when the period before has nothing in it.
    before: past.length > 0 ? { ...before, totals: sumLedger(past) } : null,
    salariesOutside: salariesOutside(books, range, ctx),
    chart: { unit: columns.unit, columns: chartData(entries, columns, startDay) },
    jobs: { ...jobSums(jobs), list: newest(jobs), services: splitJobs(jobs, (j) => j.service, SERVICES) },
    technicians: splitJobs(jobs, (j) => j.technicianId),
    direct: saleSums(sales),
    leads: leadsReport(books, jobs, marketing, range, timeZone),
    customers: customersReport(books, jobs, sales, range),
    money: moneyReport(books, range, today),
    parts: partsReport(books, jobs, sales, range),
    salaries: salariesReport(entries),
    expenses: expensesReport(entries),
    checks: findProblems(books, { jobs, sales, entries }, range, ctx),
  };
}

/** How many records are probably wrong: the number on the "To check" tab. */
export const wrongCount = (report) => sumMinor(report.checks.filter((c) => c.level === 'wrong').map((c) => c.records.length));
