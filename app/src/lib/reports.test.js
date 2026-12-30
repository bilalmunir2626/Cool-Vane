import { describe, it, expect } from 'vitest';
import { buildBooks, buildReport, changeFrom, entriesOf, hasRecords, percentOf, wrongCount } from './reports.js';
import { byCategory, buildExpenses, compareWithLast } from './expenses.js';
import { invoiceStats, jobsToInvoice, manualRevenue } from './invoices.js';
import { jobStats } from './jobs.js';
import { leadStats } from './leads.js';
import { addMonths, monthSpan } from './months.js';
import { partsMoney } from './parts.js';
import { buildPeople, payrollMonth } from './payroll.js';
import { periodDates } from './periods.js';
import { monthProfit } from './profit.js';
import { DEC, EMPTY, NOV, company, currency, expense, invoice, invoicePart, job, jobPart, lead, move, payroll, timeZone, today } from './reportsSample.js';
import { addDays, dayRange } from './time.js';

const ctx = { startDay: 1, today, timeZone };

const report = (raw, range, at = ctx) => buildReport(buildBooks({ ...EMPTY, ...raw }, currency), range, at);
/** The same records, the way the Dashboard reads them. */
const dashboard = (raw, month, { startDay = 1, today: day = today } = {}) => {
  const all = { ...EMPTY, ...raw };
  return monthProfit(
    { jobs: all.jobs, invoices: all.invoices, outs: all.moves.filter((m) => m.kind === 'out'), people: buildPeople(all.payroll, currency), expenses: buildExpenses(all.expenses, currency) },
    month,
    { currency, startDay, today: day },
  );
};

describe('the profit of any two dates', () => {
  it('one month, line by line', () => {
    const { totals } = report(company, NOV);
    // Jobs 1200 + 400 + 150 and invoice 300. The void one, the one that does not count and the one of job 2 are left out.
    expect(totals).toMatchObject({
      revenue: 2050000,
      parts: (100 + 10 + 40 + 15) * 1000,
      payroll: (300 + 50 - 20 + 250) * 1000,
      marketing: 100000,
      otherExpenses: 600000,
      costs: 1445000,
      profit: 605000,
      after: 605000,
      coming: 0,
      jobs: 3,
    });
  });

  it('is the same as on the Dashboard', () => {
    for (const month of ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01']) {
      const { first, last } = monthSpan(month);
      const { totals } = report(company, { from: first, to: last });
      const { revenue, parts, payroll: salaries, marketing, otherExpenses, profit, after } = dashboard(company, month);
      expect(totals, month).toMatchObject({ revenue, parts, payroll: salaries, marketing, otherExpenses, profit, after });
    }
  });

  it('leaves out what has not come off yet, and says when it will', () => {
    const { totals } = report(company, DEC);
    expect(totals).toMatchObject({ revenue: 1700000, parts: 65000, payroll: 0, otherExpenses: 25500, profit: 1609500 });
    expect(totals.later.payroll).toEqual({ coming: 550000, nextOn: '2026-12-25', lastOn: '2026-12-28' });
    expect(totals.later.otherExpenses).toEqual({ coming: 600000, nextOn: '2026-12-28', lastOn: '2026-12-28' });
    expect(totals.later.marketing).toEqual({ coming: 0, nextOn: null, lastOn: null });
    expect(totals.coming).toBe(1150000);
    expect(totals.after).toBe(459500);
    // On the last day of the year all of it has come off.
    expect(report(company, DEC, { ...ctx, today: '2026-12-31' }).totals).toMatchObject({ profit: 459500, after: 459500, coming: 0 });
  });

  it('takes both ends of the dates and nothing outside them', () => {
    expect(report(company, { from: '2026-11-20', to: '2026-11-28' }).totals).toMatchObject({ revenue: 1600000, parts: 100000, payroll: 580000 });
    expect(report(company, { from: '2026-11-21', to: '2026-11-27' }).totals).toMatchObject({ revenue: 0, parts: 0, payroll: 330000 });
    expect(report(company, { from: '2026-11-20', to: '2026-11-20' }).totals).toMatchObject({ revenue: 1200000, parts: 100000, payroll: 0, profit: 1100000 });
  });

  it('can be a loss, and nothing at all is zero', () => {
    expect(report(company, { from: '2026-11-29', to: '2026-11-30' }).totals.profit).toBe(-600000);
    const none = report({}, NOV);
    expect(none.totals).toMatchObject({ revenue: 0, costs: 0, profit: 0, after: 0, coming: 0, jobs: 0 });
    expect(none.before).toBeNull();
    expect(none.checks).toEqual([]);
    expect(Object.is(none.totals.costs, -0) || Object.is(none.totals.parts, -0) || Object.is(none.totals.profit, -0)).toBe(false);
  });

  it('has a record for every amount, and they add up to the line', () => {
    const r = report(company, NOV);
    const of = (line) => entriesOf(r.entries, line);
    expect(of('revenue').counted.map((e) => [e.type, e.record.number, e.amount])).toEqual([
      ['job', 3, 400000],
      ['job', 2, 1200000],
      ['invoice', 1, 300000],
      ['job', 4, 150000],
    ]);
    expect(of('parts').counted.map((e) => [e.type, e.amount])).toEqual([['jobParts', -100000], ['invoiceParts', -40000], ['stockOut', -15000], ['jobParts', -10000]]);
    expect(of('payroll').counted.map((e) => [e.record.personId, e.day, e.amount])).toEqual([['s2', '2026-11-28', -250000], ['s1', '2026-11-25', -330000]]);
    expect(of('marketing').counted).toHaveLength(2);
    expect(new Set(r.entries.map((e) => e.key)).size).toBe(r.entries.length);
    // Still to come: the next one first.
    expect(entriesOf(report(company, DEC).entries, 'payroll').later.map((e) => e.day)).toEqual(['2026-12-25', '2026-12-28']);
  });
});

describe('salaries on a day outside the dates', () => {
  it('are named, before and after the dates', () => {
    expect(report(company, { from: '2026-12-01', to: '2026-12-15' }).salariesOutside).toEqual([{ month: '2026-12', amount: 550000, nextOn: '2026-12-25', lastOn: '2026-12-28' }]);
    expect(report(company, { from: '2026-11-26', to: '2026-12-10' }).salariesOutside).toEqual([
      { month: '2026-11', amount: 330000, nextOn: '2026-11-25', lastOn: '2026-11-25' },
      { month: '2026-12', amount: 550000, nextOn: '2026-12-25', lastOn: '2026-12-28' },
    ]);
  });
  it('never happen for whole months', () => {
    expect(report(company, NOV).salariesOutside).toEqual([]);
    expect(report(company, { from: '2026-01-01', to: '2026-12-31' }).salariesOutside).toEqual([]);
  });
});

describe('compared with the period before', () => {
  it('a finished month with the month before', () => {
    const r = report(company, NOV);
    expect(r.before).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
    expect(r.before.totals).toMatchObject({ revenue: 900000, payroll: 300000, profit: 600000 });
  });
  it('the running month with the same days', () => {
    const r = report(company, DEC);
    expect(r.before).toMatchObject({ from: '2026-11-01', to: '2026-11-22' });
    // Job 2 and 4, invoice 1. Salaries of November came off on the 25th, so they are not in it.
    expect(r.before.totals).toMatchObject({ revenue: 1650000, payroll: 0, otherExpenses: 0, marketing: 100000 });
  });
  it('is not shown when there was nothing', () => {
    expect(report(company, { from: '2026-09-01', to: '2026-09-30' }).before).toBeNull();
    expect(report(company, { from: '2026-12-23', to: '2026-12-31' }).before).toBeNull();
  });
  it('gives a percentage only when it means something', () => {
    expect(changeFrom(1500, 1000)).toEqual({ diff: 500, percent: 50 });
    expect(changeFrom(0, 1000)).toEqual({ diff: -1000, percent: -100 });
    expect(changeFrom(500, 0)).toEqual({ diff: 500, percent: null });
    expect(changeFrom(500, -200)).toEqual({ diff: 700, percent: null });
    expect(changeFrom(-500, 200)).toEqual({ diff: -700, percent: null });
    expect(percentOf(1, 3)).toBe(33.3);
    expect(percentOf(5, 0)).toBeNull();
  });
});

describe('the chart', () => {
  it('has a column for each day of the month, and they add up', () => {
    const { chart, totals } = report(company, NOV);
    expect(chart.unit).toBe('day');
    expect(chart.columns).toHaveLength(30);
    expect(chart.columns[19]).toMatchObject({ key: '2026-11-20', revenue: 1200000, costs: 100000, profit: 1100000, jobs: 1 });
    expect(chart.columns[27]).toMatchObject({ revenue: 400000, costs: 250000, profit: 150000 });
    const sum = (key) => chart.columns.reduce((n, c) => n + c[key], 0);
    expect([sum('revenue'), sum('costs'), sum('profit'), sum('jobs')]).toEqual([totals.revenue, totals.costs, totals.profit, totals.jobs]);
  });
  it('has the company months of a year, the same as the Dashboard shows for each of them', () => {
    const { chart } = report(company, { from: '2026-01-01', to: '2026-12-31' });
    expect(chart.unit).toBe('month');
    for (const c of chart.columns) expect(c.profit, c.key).toBe(dashboard(company, c.key).profit);
  });
});

describe('jobs and technicians', () => {
  it('jobs by service, with a line for the ones without a service', () => {
    const { jobs, direct } = report(company, NOV);
    expect(jobs).toMatchObject({ jobs: 3, revenue: 1750000, parts: 110000, left: 1640000, average: 583333 });
    expect(jobs.services).toEqual([
      { key: 'installation', jobs: 1, revenue: 1200000, parts: 100000, left: 1100000, average: 1200000 },
      { key: 'cleaning', jobs: 1, revenue: 400000, parts: 0, left: 400000, average: 400000 },
      { key: null, jobs: 1, revenue: 150000, parts: 10000, left: 140000, average: 150000 },
    ]);
    expect(direct).toEqual({ invoices: 1, revenue: 300000, parts: 40000, left: 260000 });
    expect(jobs.list.map((j) => j.number)).toEqual([3, 2, 4]);
  });
  it('each technician', () => {
    expect(report(company, NOV).technicians).toEqual([
      { key: 's1', jobs: 2, revenue: 1350000, parts: 110000, left: 1240000, average: 675000 },
      { key: 's2', jobs: 1, revenue: 400000, parts: 0, left: 400000, average: 400000 },
    ]);
  });
});

describe('leads and marketing', () => {
  it('counts new leads on the day they came in, won and lost ones on the day they were closed', () => {
    const { leads } = report(company, NOV);
    expect(leads).toMatchObject({ created: 5, won: 1, lost: 2, winRate: 33.3 });
    expect(leads.lostReasons).toEqual([{ key: 'price', count: 2, share: 100 }]);
    const dec = report(company, DEC).leads;
    expect(dec).toMatchObject({ created: 0, won: 0, lost: 1, winRate: 0, lostReasons: [{ key: null, count: 1, share: 100 }] });
    expect(report(company, { from: '2026-10-01', to: '2026-10-31' }).leads.winRate).toBeNull();
  });
  it('shows for each source what was spent, what a lead cost and what its jobs brought in', () => {
    expect(report(company, NOV).leads.sources).toEqual([
      { key: 'whatsapp', leads: 2, won: 0, spent: 0, perLead: null, jobs: 1, revenue: 1200000 },
      { key: 'google', leads: 2, won: 1, spent: 80000, perLead: 40000, jobs: 1, revenue: 400000 },
      { key: 'instagram', leads: 1, won: 0, spent: 0, perLead: null, jobs: 0, revenue: 0 },
      { key: null, leads: 0, won: 0, spent: 20000, perLead: null, jobs: 1, revenue: 150000 },
    ]);
  });
  it('uses the company day, not the day in London', () => {
    // 11:30 PM on 30 November in Kuwait is still November; half an hour after midnight is December.
    const leads = [lead('a', '2026-11-30T20:30:00Z', 'google'), lead('b', '2026-11-30T21:30:00Z', 'google')];
    expect(report({ leads }, NOV).leads.created).toBe(1);
    expect(report({ leads }, DEC).leads.created).toBe(1);
  });
  it('leaves out advertising that is still to come', () => {
    const expenses = [expense('a', '2026-12-10', 50, 'marketing', { lead_source: 'tiktok' }), expense('b', '2026-12-30', 70, 'marketing', { lead_source: 'tiktok' })];
    expect(report({ expenses }, DEC).leads.sources).toEqual([{ key: 'tiktok', leads: 0, won: 0, spent: 50000, perLead: null, jobs: 0, revenue: 0 }]);
  });
});

describe('customers', () => {
  it('who spent the most, who is new and who came back', () => {
    const { customers } = report(company, NOV);
    expect(customers).toMatchObject({ count: 3, isNew: 2, cameBack: 1, average: 683333 });
    expect(customers.rows).toEqual([
      { key: 'c1', jobs: 1, invoices: 0, revenue: 1200000, isNew: false },
      { key: 'c2', jobs: 2, invoices: 0, revenue: 550000, isNew: true },
      { key: 'c3', jobs: 0, invoices: 1, revenue: 300000, isNew: true },
    ]);
    expect(report(company, DEC).customers).toMatchObject({ count: 1, isNew: 0, cameBack: 1 });
  });
  it('someone who bought before with an invoice is not new, also when it does not count in the profit', () => {
    const raw = { jobs: [job(1, '2026-11-10', 10)], invoices: [invoice(1, '2026-10-01', 5, { counts_in_profit: false })] };
    expect(report(raw, NOV).customers).toMatchObject({ isNew: 0, cameBack: 1 });
    raw.invoices[0].status = 'void';
    expect(report(raw, NOV).customers).toMatchObject({ isNew: 1, cameBack: 0 });
  });
});

describe('money received and owed', () => {
  const pay = (id, amount, paid_on, method = 'cash') => ({ id, amount, paid_on, method });
  const raw = {
    jobs: [job(1, '2026-10-05', 100), job(2, '2026-11-05', 200), job(3, '2026-12-01', 0), job(4, '2026-12-02', 300)],
    invoices: [
      invoice(1, '2026-10-06', 100, { job_id: 'j1', due_on: '2026-10-20', paid_amount: 60, payments: [pay('a', 40, '2026-11-02'), pay('b', 20, '2026-12-22', 'card')] }), // 63 days late
      invoice(2, '2026-11-01', 50, { due_on: '2026-11-22', vat_rate: 5, vat_amount: 2.5 }), // 30 days late
      invoice(3, '2026-11-20', 80, { due_on: '2026-11-21', paid_amount: 30, payments: [pay('c', 30, '2026-11-20', 'transfer')] }), // 31 days late
      invoice(4, '2026-12-20', 70, { due_on: '2026-12-22' }), // due today, so not late
      invoice(5, '2026-12-01', 10, { due_on: '2026-12-01', paid_amount: 10, payments: [pay('d', 10, '2026-12-01')] }),
      invoice(6, '2026-10-01', 999, { status: 'void', job_id: 'j2', vat_rate: 5, vat_amount: 49.95 }),
    ],
  };

  it('payments count on the day they came in, whatever they were for', () => {
    const { money } = report(raw, NOV);
    expect(money.received).toBe(70000);
    expect(money.methods).toEqual([
      { key: 'cash', count: 1, amount: 40000, share: 57.1 },
      { key: 'transfer', count: 1, amount: 30000, share: 42.9 },
    ]);
    expect(money.payments.map((p) => p.id)).toEqual(['c', 'a']);
    expect(report(raw, DEC).money.received).toBe(30000);
  });
  it('what is owed is always as of today, in groups by how late it is', () => {
    const { owed } = report(raw, NOV).money;
    expect(owed.rows.map((o) => [o.invoice.number, o.balance, o.daysLate])).toEqual([[1, 40000, 63], [3, 50000, 31], [2, 52500, 30], [4, 70000, 0]]);
    expect(owed.ages).toEqual([
      { key: 'notDue', count: 1, amount: 70000 },
      { key: 'upTo30', count: 1, amount: 52500 },
      { key: 'upTo60', count: 1, amount: 50000 },
      { key: 'over60', count: 1, amount: 40000 },
    ]);
    expect(owed).toMatchObject({ amount: 212500, late: 142500, lateCount: 3 });
    expect(report(raw, DEC).money.owed).toEqual(owed);
  });
  it('finds the same Done jobs without an invoice as the Invoices page', () => {
    const { toInvoice } = report(raw, NOV).money;
    // Job 2 only had an invoice that is void now.
    expect(toInvoice.rows.map((j) => j.number)).toEqual([2, 3, 4]);
    expect(toInvoice.amount).toBe(500000);
    const same = jobsToInvoice(raw.jobs.map((j) => ({ ...j, invoices: raw.invoices.filter((i) => i.job_id === j.id) })));
    expect(toInvoice.rows.map((j) => j.id)).toEqual(same.map((j) => j.id));
  });
  it('agrees with the numbers on the Invoices page', () => {
    const s = invoiceStats(raw.invoices, { currency, today, first: DEC.from, last: DEC.to });
    const { money } = report(raw, DEC);
    expect([money.received, money.owed.amount, money.owed.rows.length, money.owed.late, money.owed.lateCount]).toEqual([s.collected, s.unpaid, s.unpaidCount, s.overdue, s.overdueCount]);
  });
  it('VAT by rate, on the day of the invoice and never for a void one', () => {
    expect(report(raw, NOV).money.vat).toEqual({
      amount: 2500,
      rows: [
        { key: 500, count: 1, subtotal: 50000, vat: 2500, total: 52500 },
        { key: 0, count: 1, subtotal: 80000, vat: 0, total: 80000 },
      ],
    });
    expect(report(raw, { from: '2026-10-01', to: '2026-10-31' }).money.vat).toMatchObject({ amount: 0, rows: [{ key: 0, count: 1 }] });
  });
});

describe('parts', () => {
  it('sold ones with their profit, the rest with what it cost, and stock that was bought', () => {
    const { parts, totals } = report(company, NOV);
    expect(parts.sold).toEqual({
      amount: 340000,
      cost: 120000,
      profit: 220000,
      rows: [{ key: 'p1', partId: 'p1', name: 'Capacitor 45uF', unit: 'piece', qty: 500, amount: 340000, cost: 120000, profit: 220000 }],
    });
    expect(parts.used).toEqual({
      inService: 30000,
      takenOut: 15000,
      cost: 45000,
      rows: [
        { key: 'name:gas', partId: null, name: 'Gas', unit: null, qty: 100, inService: 20000, takenOut: 0, cost: 20000 },
        { key: 'p1', partId: 'p1', name: 'Capacitor 45uF', unit: 'piece', qty: 100, inService: 0, takenOut: 15000, cost: 15000 },
        { key: 'p2', partId: 'p2', name: 'Copper pipe', unit: 'meter', qty: 250, inService: 10000, takenOut: 0, cost: 10000 },
      ],
    });
    expect(parts.sold.cost + parts.used.cost).toBe(totals.parts);
    // Bought for 500, but that does not lower the profit.
    expect(parts.bought.cost).toBe(500000);
    expect(parts.bought.rows[0]).toMatchObject({ day: '2026-11-04', name: 'Capacitor 45uF', qty: 2000, unitCost: 25000, cost: 500000, supplier: 'Al Ahli' });
  });
  it('agrees with the Dashboard', () => {
    for (const range of [NOV, DEC]) {
      const { parts } = report(company, range);
      const money = partsMoney({ jobs: company.jobs, invoices: company.invoices, outs: company.moves.filter((m) => m.kind === 'out') }, { currency, first: range.from, last: range.to });
      expect({ sold: parts.sold.amount, soldCost: parts.sold.cost, outCost: parts.used.takenOut, inService: parts.used.inService }).toEqual({ sold: money.sold, soldCost: money.soldCost, outCost: money.outCost, inService: money.inService });
    }
  });
  it('the same part typed by hand in two ways is one row', () => {
    const jobs = [job(1, '2026-11-01', 10, { parts_cost: 3 }), job(2, '2026-11-02', 10, { parts_cost: 4 })];
    const jobParts = [jobPart('a', 'j1', null, 'Gas R410 ', 1, 3), jobPart('b', 'j2', null, 'gas r410', 2, 4)];
    expect(report({ jobs, jobParts }, NOV).parts.used.rows).toMatchObject([{ qty: 300, cost: 7000 }]);
  });
});

describe('salaries and expenses', () => {
  it('the cost of each person, with what is still to come apart', () => {
    expect(report(company, NOV).salaries).toEqual([
      { key: 's1', months: 1, salary: 300000, extra: 50000, deduction: 20000, cost: 330000, counted: 330000, coming: 0 },
      { key: 's2', months: 1, salary: 250000, extra: 0, deduction: 0, cost: 250000, counted: 250000, coming: 0 },
    ]);
    const year = report(company, { from: '2026-01-01', to: '2026-12-31' }).salaries;
    expect(year).toEqual([
      { key: 's1', months: 4, salary: 1200000, extra: 50000, deduction: 20000, cost: 1230000, counted: 930000, coming: 300000 },
      { key: 's2', months: 2, salary: 500000, extra: 0, deduction: 0, cost: 500000, counted: 250000, coming: 250000 },
    ]);
  });
  it('the cost of each category, Marketing too', () => {
    const { expenses } = report(company, NOV);
    expect(expenses.categories).toEqual([
      { key: 'rent', count: 1, amount: 600000, coming: 0, share: 85.7 },
      { key: 'marketing', count: 2, amount: 100000, coming: 0, share: 14.3 },
    ]);
    expect(expenses).toMatchObject({ counted: 700000, coming: 0 });
    expect(expenses.list.map((e) => e.id)).toEqual(['e3', 'e2', 'e1']);
    const dec = report(company, DEC).expenses;
    expect(dec.categories).toEqual([
      { key: 'fuel', count: 1, amount: 25500, coming: 0, share: 100 },
      { key: 'rent', count: 1, amount: 0, coming: 600000, share: 0 },
    ]);
    expect(dec.list.map((e) => [e.id, e.later])).toEqual([['e5', true], ['e4', false]]);
  });
});

describe('records to check', () => {
  const raw = {
    staff: company.staff,
    jobs: [
      job(1, '2026-11-03', 0, { technician_id: 's1', service: 'repair', source: 'google' }),
      job(2, '2026-11-04', 50, { technician_id: 's1', service: 'repair', source: 'google', parts_cost: 70 }),
      job(3, '2026-11-05', 50, { parts_cost: 0 }),
      { ...job(4, null, 40), status: 'in_progress', scheduled_on: '2026-11-06' },
      { ...job(5, null, 40), status: 'scheduled', scheduled_on: '2026-12-22' }, // today: still time
      { ...job(6, null, 40), status: 'scheduled', scheduled_on: null },
      { ...job(7, null, 40), status: 'scheduled', scheduled_on: '2026-10-30' },
      job(8, '2026-12-30', 50, { technician_id: 's2', service: 'repair', source: 'google' }),
    ],
    jobParts: [jobPart('a', 'j2', null, 'Fan motor', 1, 70), jobPart('b', 'j3', null, 'Filter', 1, 0), jobPart('c', 'j8', null, 'Filter', 1, 0)],
    invoices: [invoice(1, '2026-11-08', 30, { counts_in_profit: false }), invoice(2, '2026-11-09', 30)],
    invoiceParts: [invoicePart('l1', 'i2', 'p1', 'Capacitor', 1, 30, 0), invoicePart('l2', 'i1', 'p1', 'Capacitor', 1, 30, 0)],
    moves: [move('m1', 'out', '2026-11-10', 0), move('m2', 'out', '2026-11-11', 4), move('m3', 'in', '2026-11-11', 0)],
    expenses: [expense('e1', '2026-11-12', 5, 'marketing'), expense('e2', '2026-11-13', 5, 'marketing', { lead_source: 'google' }), expense('e3', '2026-11-14', 5, 'rent')],
    payroll: payroll([{ id: 's2', since: '2026-01-01', basic: 100 }]),
  };
  const found = (range) => Object.fromEntries(report(raw, range).checks.map((c) => [c.key, [c.level, c.records.map((r) => r.number ?? r.id)]]));

  it('are found once each, the newest first', () => {
    expect(found(NOV)).toEqual({
      noPrice: ['wrong', [1]],
      notDone: ['wrong', [4]],
      noPartCost: ['wrong', ['m1', 'invoice:l1', 'job:b']],
      notOnPayroll: ['look', ['s1']],
      belowCost: ['look', [2]],
      notCounted: ['look', [1]],
      noTechnician: ['detail', [3]],
      noService: ['detail', [3]],
      noSource: ['detail', [3]],
      marketingNoSource: ['detail', ['e1']],
    });
    expect(wrongCount(report(raw, NOV))).toBe(5);
  });
  it('look only at these dates', () => {
    expect(found(DEC)).toEqual({ futureDone: ['wrong', [8]], noPartCost: ['wrong', ['job:c']] });
    expect(found({ from: '2026-10-01', to: '2026-10-31' })).toEqual({ notDone: ['wrong', [7]] });
  });
  it('someone who joined the payroll later is named only for the months before', () => {
    const later = { ...raw, payroll: payroll([{ id: 's1', since: '2026-12-01', basic: 100 }]) };
    expect(report(later, NOV).checks.find((c) => c.key === 'notOnPayroll').records).toEqual([{ id: 's1', jobs: 2 }]);
    expect(report(later, { from: '2026-11-01', to: '2026-12-31' }).checks.find((c) => c.key === 'notOnPayroll').records).toEqual([{ id: 's2', jobs: 1 }]);
  });
});

// ---------- Many made-up companies ----------

/** The same "random" numbers each time, so a failure can be repeated. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function madeUp(seed, startDay) {
  const next = random(seed);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const day = () => addDays('2025-11-20', Math.floor(next() * 420)); // to 13 January 2027
  const amount = (max) => Math.round(next() * max * 1000) / 1000;
  const many = (count, make) => Array.from({ length: count }, (_, i) => make(i + 1));

  const jobParts = [];
  const invoiceParts = [];
  const jobs = many(120, (n) => {
    const parts = many(Math.floor(next() * 3), (i) => jobPart(`${n}-${i}`, `j${n}`, pick(['p1', 'p2', null]), pick(['Gas', 'Filter']), 2, amount(9), next() < 0.5 ? null : amount(15)));
    jobParts.push(...parts);
    const sum = (rows, key) => Math.round(rows.reduce((t, p) => t + p[key], 0) * 1000) / 1000;
    const priced = parts.filter((p) => p.unit_price !== null);
    const on = day();
    const status = pick(['completed', 'completed', 'completed', 'scheduled', 'in_progress']);
    return job(n, on, Math.round((sum(priced, 'price_total') + amount(300)) * 1000) / 1000, {
      customer_id: pick(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']),
      technician_id: pick(['s1', 's2', 's3', null]),
      source: pick(['whatsapp', 'google', 'own-source', null]),
      service: pick(['repair', 'cleaning', 'own-service', null]),
      status,
      done_on: status === 'completed' ? on : null,
      parts_cost: sum(parts, 'total_cost'),
      parts_price: sum(priced, 'price_total'),
      parts_sold_cost: sum(priced, 'total_cost'),
    });
  });
  const invoices = many(50, (n) => {
    const ofJob = next() < 0.4 ? pick(jobs.filter((j) => j.done_on)) : null;
    const parts = ofJob ? [] : many(Math.floor(next() * 3), (i) => invoicePart(`${n}-${i}`, `i${n}`, 'p1', 'Capacitor', 1, amount(20), amount(9)));
    invoiceParts.push(...parts);
    const sum = (key) => Math.round(parts.reduce((t, p) => t + p[key], 0) * 1000) / 1000;
    const subtotal = ofJob ? ofJob.charge : Math.round((sum('line_total') + amount(100) + 1) * 1000) / 1000;
    return invoice(n, day(), subtotal, {
      job_id: ofJob?.id ?? null,
      customer_id: ofJob?.customer_id ?? pick(['c1', 'c2', 'c8']),
      status: next() < 0.15 ? 'void' : 'issued',
      counts_in_profit: next() < 0.85,
      parts_sales: sum('line_total'),
      parts_cost: sum('cost_total'),
    });
  });
  return {
    jobs,
    jobParts,
    invoices,
    invoiceParts,
    moves: many(30, (n) => move(`m${n}`, pick(['in', 'out']), day(), amount(20))),
    expenses: many(80, (n) => expense(`e${n}`, day(), amount(90) + 0.001, pick(['marketing', 'rent', 'fuel', 'own-category']), { lead_source: pick([null, 'google', 'whatsapp']) })),
    leads: many(60, (n) => {
      const stage = pick(['new', 'won', 'lost']);
      const at = `${day()}T${pick(['00:30', '20:59', '21:01', '12:00'])}:00Z`;
      return lead(`l${n}`, at, pick(['whatsapp', 'google', 'own-source']), { stage, closed_at: stage === 'new' ? null : at, lost_reason: stage === 'lost' ? pick(['price', null]) : null });
    }),
    payroll: payroll(
      [
        { id: 's1', since: '2025-12-10', basic: 300.5, payDay: 31, items: [{ month: '2026-03', kind: 'bonus', amount: 10 }, { month: '2026-05', kind: 'salary', amount: 111 }] },
        { id: 's2', since: '2026-02-01', basic: 250, payDay: 1, timing: 'next' },
        { id: 'office', since: '2026-06-15', basic: 400, payDay: 28, items: [{ month: '2026-08', kind: 'deduction', amount: 25.25 }, { month: '2026-08', kind: 'advance', amount: 25 }] },
      ],
      startDay,
    ),
  };
}

const LAST = addMonths('2026-12', 1);
for (const startDay of [1, 5, 16, 26]) {
  describe(`made-up companies, month starts on day ${startDay}`, () => {
    const seeds = [1, 2, 3, 4, 5, 6].map((s) => s * 100 + startDay);

    it('every month has the same profit as the Dashboard', () => {
      for (const seed of seeds) {
        const raw = madeUp(seed, startDay);
        const books = buildBooks({ ...EMPTY, ...raw }, currency);
        for (let month = '2025-11'; month <= LAST; month = addMonths(month, 1)) {
          const { first, last } = monthSpan(month, startDay);
          const { totals, parts } = buildReport(books, { from: first, to: last }, { startDay, today, timeZone });
          const d = dashboard(raw, month, { startDay });
          expect(totals, `${seed} ${month}`).toMatchObject({
            revenue: d.revenue,
            parts: d.parts,
            payroll: d.payroll,
            marketing: d.marketing,
            otherExpenses: d.otherExpenses,
            profit: d.profit,
            after: d.after,
            later: {
              payroll: d.later.payroll,
              marketing: { coming: d.later.marketing.coming, nextOn: d.later.marketing.nextOn, lastOn: d.later.marketing.lastOn },
              otherExpenses: { coming: d.later.otherExpenses.coming, nextOn: d.later.otherExpenses.nextOn, lastOn: d.later.otherExpenses.lastOn },
            },
          });
          expect({ sold: parts.sold.amount, soldCost: parts.sold.cost, inService: parts.used.inService, outCost: parts.used.takenOut }).toEqual({
            sold: d.money.sold,
            soldCost: d.money.soldCost,
            inService: d.money.inService,
            outCost: d.money.outCost,
          });
        }
      }
    });

    it('days, weeks and months add up to the same as all of it together', () => {
      const raw = madeUp(seeds[0], startDay);
      const books = buildBooks({ ...EMPTY, ...raw }, currency);
      const at = { startDay, today, timeZone };
      const KEYS = ['revenue', 'parts', 'payroll', 'marketing', 'otherExpenses', 'costs', 'profit', 'coming', 'after', 'jobs'];
      const whole = buildReport(books, { from: '2026-01-03', to: '2027-01-10' }, at).totals;
      for (const step of [1, 7, 31, 100]) {
        const sums = Object.fromEntries(KEYS.map((k) => [k, 0]));
        for (let from = '2026-01-03'; from <= '2027-01-10'; from = addDays(from, step)) {
          const end = addDays(from, step - 1);
          const part = buildReport(books, { from, to: end < '2027-01-10' ? end : '2027-01-10' }, at).totals;
          for (const k of KEYS) sums[k] += part[k];
        }
        for (const k of KEYS) expect(sums[k], `${k}, ${step} days`).toBe(whole[k]);
      }
    });

    it('every section adds up to the profit table, whatever the dates are', () => {
      const add = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
      for (const seed of seeds) {
        const books = buildBooks({ ...EMPTY, ...madeUp(seed, startDay) }, currency);
        const next = random(seed);
        for (let i = 0; i < 12; i += 1) {
          const from = addDays('2025-11-20', Math.floor(next() * 380));
          const to = addDays(from, Math.floor(next() * [1, 10, 40, 400][i % 4]));
          const r = buildReport(books, { from, to }, { startDay, today, timeZone });
          const t = r.totals;
          const where = `${seed} ${from} ${to}`;
          // The records behind the report add up to the net profit.
          expect(add(r.entries.filter((e) => !e.later), 'amount'), where).toBe(t.profit);
          // Revenue and parts by service, technician, source and customer.
          for (const rows of [r.jobs.services, r.technicians]) {
            expect(add(rows, 'revenue') + r.direct.revenue, where).toBe(t.revenue);
            expect(add(rows, 'parts') + r.direct.parts + r.parts.used.takenOut, where).toBe(t.parts);
            expect(add(rows, 'jobs'), where).toBe(t.jobs);
          }
          expect(add(r.leads.sources, 'revenue') + r.direct.revenue, where).toBe(t.revenue);
          expect(add(r.leads.sources, 'spent'), where).toBe(t.marketing);
          expect(add(r.leads.sources, 'leads'), where).toBe(r.leads.created);
          expect(add(r.leads.sources, 'won'), where).toBe(r.leads.won);
          expect(add(r.customers.rows, 'revenue'), where).toBe(t.revenue);
          expect(add(r.customers.rows, 'jobs'), where).toBe(t.jobs);
          expect(r.customers.isNew + r.customers.cameBack, where).toBe(r.customers.rows.length);
          expect(r.parts.sold.cost + r.parts.used.cost, where).toBe(t.parts);
          expect(add(r.parts.sold.rows, 'profit'), where).toBe(r.parts.sold.profit);
          expect(add(r.parts.used.rows, 'cost'), where).toBe(r.parts.used.cost);
          expect(add(r.salaries, 'counted'), where).toBe(t.payroll);
          expect(add(r.salaries, 'coming'), where).toBe(t.later.payroll.coming);
          for (const s of r.salaries) expect(s.salary + s.extra - s.deduction, where).toBe(s.counted + s.coming);
          expect(add(r.expenses.categories, 'amount'), where).toBe(t.marketing + t.otherExpenses);
          expect(add(r.expenses.categories, 'coming'), where).toBe(t.later.marketing.coming + t.later.otherExpenses.coming);
          expect(add(r.money.owed.ages, 'amount'), where).toBe(r.money.owed.amount);
          if (r.chart.unit) for (const key of ['revenue', 'costs', 'profit', 'jobs']) expect(add(r.chart.columns, key), where).toBe(t[key]);
        }
      }
    });
  });
}

describe('the other pages show the same numbers', () => {
  const now = new Date('2026-12-22T09:00:00Z');
  it('Jobs, Leads, Payroll and Expenses, for this month', () => {
    for (const startDay of [1, 26]) {
      const raw = madeUp(77 + startDay, startDay);
      const range = periodDates('month', { today, startDay, country: 'KW' });
      const r = report(raw, range, { startDay, today, timeZone });
      const jobs = jobStats(raw.jobs, { currency, timeZone, monthStart: startDay, now });
      expect([r.jobs.jobs, r.jobs.revenue, r.jobs.parts]).toEqual([jobs.completedThisMonth, jobs.revenue, jobs.parts]);
      expect(r.direct.revenue).toBe(manualRevenue(raw.invoices, { currency, first: range.from, last: range.to }));
      const pay = payrollMonth(buildPeople(raw.payroll, currency), '2026-12', { startDay, today });
      expect(r.salaries.reduce((n, s) => n + s.cost, 0)).toBe(pay.cost);
      const list = buildExpenses(raw.expenses, currency).filter((e) => e.spentOn >= range.from && e.spentOn <= range.to);
      expect(r.expenses.categories.map((c) => [c.key, c.count, c.amount + c.coming])).toEqual(expect.arrayContaining(byCategory(list).map((c) => [c.category, c.count, c.amount])));
      const { start, end } = dayRange(range.from, range.to, timeZone);
      const won = raw.leads.filter((l) => l.stage === 'won' && new Date(l.closed_at) >= start && new Date(l.closed_at) < end);
      expect(r.leads.won).toBe(won.length);
    }
  });
  it('the comparison is the one of the Expenses page', () => {
    const raw = madeUp(9, 1);
    const all = buildExpenses(raw.expenses, currency);
    for (const month of ['2026-12', '2026-11', '2026-06']) {
      const { first, last } = monthSpan(month);
      const r = report(raw, { from: first, to: last });
      const cost = (t) => t.marketing + t.otherExpenses;
      const other = compareWithLast(all, month, { startDay: 1, today });
      expect(cost(r.totals) - cost(r.before.totals), month).toBe(other.diff);
    }
  });
  it('leads won this month are the ones on the Leads page', () => {
    const raw = madeUp(5, 1);
    const stats = leadStats(raw.leads, { timeZone, monthStart: 1, now });
    const { leads } = report(raw, DEC);
    expect(leads.won).toBe(stats.wonThisMonth);
  });
});

describe('a company that just started', () => {
  const has = (raw) => hasRecords(buildBooks({ ...EMPTY, ...raw }, currency));
  it('has nothing to report about until its first record', () => {
    expect(has({})).toBe(false);
    expect(has({ jobs: [job(1, '2026-12-01', 10)] })).toBe(true);
    expect(has({ invoices: [invoice(1, '2026-12-01', 10)] })).toBe(true);
    expect(has({ leads: [lead('l1', '2026-12-01T08:00:00Z', 'google')] })).toBe(true);
    expect(has({ expenses: [expense('e1', '2026-12-01', 5)] })).toBe(true);
    expect(has({ moves: [move('m1', 'out', '2026-12-01', 5)] })).toBe(true);
    expect(has({ payroll: payroll([{ id: 's1', since: '2026-01-01', basic: 100 }]) })).toBe(true);
  });
});
