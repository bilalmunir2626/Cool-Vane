import { describe, it, expect } from 'vitest';
import { firstMonthWithMoney, monthProfit } from './profit.js';
import { buildExpenses } from './expenses.js';
import { manualRevenue } from './invoices.js';
import { jobStats } from './jobs.js';
import { monthSpan } from './months.js';
import { partsMoney } from './parts.js';
import { draftPerson, firstMonthFor, payrollMonth } from './payroll.js';

const currency = 'KWD';
const today = '2026-12-22';
const ctx = { currency, startDay: 1, today };

const job = (number, done_on, charge, extra = {}) => ({ id: `j${number}`, number, status: 'completed', done_on, charge, parts_cost: 0, parts_price: 0, parts_sold_cost: 0, ...extra });
const invoice = (number, issued_on, subtotal, extra = {}) => ({ id: `i${number}`, number, job_id: null, status: 'issued', issued_on, subtotal, total: subtotal, parts_sales: 0, parts_cost: 0, counts_in_profit: true, ...extra });
const person = (id, since, basic, extra = {}) => {
  const terms = { basic, housing: 0, transport: 0, other: 0, payDay: 25, timing: 'same', ...extra };
  return { ...draftPerson({ since, terms, firstMonth: firstMonthFor(since, terms, 1) }), id };
};
const row = (id, spent_on, amount, category = 'fuel') => ({ id, spent_on, amount, category, lead_source: null, paid_to: null, note: null, created_at: id, updated_at: id });
const expenses = (...rows) => buildExpenses(rows, currency);

const jobs = [job(1, '2026-10-12', 900), job(2, '2026-11-20', 1200, { parts_cost: 100, parts_price: 250, parts_sold_cost: 80 }), job(3, '2026-11-28', 400), job(4, '2026-12-05', 1500, { parts_cost: 60 }), { ...job(5, null, 700), status: 'scheduled' }];
const invoices = [invoice(1, '2026-11-15', 300, { parts_sales: 90, parts_cost: 40 }), invoice(2, '2026-12-02', 200), invoice(3, '2026-11-16', 999, { status: 'void' }), invoice(4, '2026-11-17', 888, { counts_in_profit: false }), invoice(5, '2026-11-18', 777, { job_id: 'j2' })];
const outs = [
  { id: 'o1', kind: 'out', cost: 15, moved_on: '2026-11-03' },
  { id: 'o2', kind: 'out', cost: 5, moved_on: '2026-12-03' },
];
const people = [person('ahmed', '2026-09-01', 300000)];
const books = { jobs, invoices, outs, people };

describe('the profit of a month', () => {
  it('takes parts, salaries, marketing and other expenses off the revenue', () => {
    const list = expenses(row('a', '2026-11-10', 80, 'marketing'), row('b', '2026-11-30', 600, 'rent'), row('c', '2026-12-01', 25.5, 'fuel'));
    const nov = monthProfit({ ...books, expenses: list }, '2026-11', ctx);
    expect(nov).toMatchObject({ month: '2026-11', revenue: 1900000, parts: 155000, payroll: 300000, marketing: 80000, otherExpenses: 600000, profit: 765000, after: 765000 });
    expect(1900000 - 155000 - 300000 - 80000 - 600000).toBe(765000);
    const dec = monthProfit({ ...books, expenses: list }, '2026-12', ctx);
    // December's salary only comes off on the 25th.
    expect(dec).toMatchObject({ revenue: 1700000, parts: 65000, payroll: 0, marketing: 0, otherExpenses: 25500, profit: 1609500, after: 1309500 });
    expect(dec.later.payroll).toEqual({ coming: 300000, nextOn: '2026-12-25', lastOn: '2026-12-25' });
  });

  it('an expense dated last month lowers last month and leaves every other month alone', () => {
    const months = ['2026-09', '2026-10', '2026-11', '2026-12'];
    const before = months.map((m) => monthProfit(books, m, ctx).profit);
    const after = months.map((m) => monthProfit({ ...books, expenses: expenses(row('a', '2026-11-20', 80)) }, m, ctx).profit);
    expect(after.map((v, i) => v - before[i])).toEqual([0, 0, -80000, 0]);
  });

  it('moving the date moves the cost, and deleting it brings the profit back', () => {
    const at = (list) => ['2026-11', '2026-12'].map((m) => monthProfit({ ...books, expenses: list }, m, ctx).profit);
    const [nov, dec] = at([]);
    expect(at(expenses(row('a', '2026-11-20', 80)))).toEqual([nov - 80000, dec]);
    expect(at(expenses(row('a', '2026-12-20', 80)))).toEqual([nov, dec - 80000]);
    expect(at(expenses(row('a', '2026-12-20', 95.25)))).toEqual([nov, dec - 95250]);
    expect(at(expenses())).toEqual([nov, dec]);
  });

  it('what is still to come is left out of the profit, and shown apart', () => {
    const list = expenses(row('a', '2026-12-28', 600, 'rent'), row('b', '2026-12-24', 50, 'marketing'), row('c', '2026-12-31', 10, 'fuel'), row('d', '2026-12-22', 1));
    const dec = monthProfit({ ...books, expenses: list }, '2026-12', ctx);
    expect(dec.profit).toBe(1700000 - 65000 - 1000);
    expect(dec.later.marketing).toMatchObject({ coming: 50000, nextOn: '2026-12-24', lastOn: '2026-12-24' });
    expect(dec.later.otherExpenses).toMatchObject({ coming: 610000, nextOn: '2026-12-28', lastOn: '2026-12-31' });
    expect(dec.after).toBe(dec.profit - 300000 - 50000 - 610000);
    // On the last day of the month everything has come off, and the two are the same.
    const end = monthProfit({ ...books, expenses: list }, '2026-12', { ...ctx, today: '2026-12-31' });
    expect(end.profit).toBe(dec.after);
    expect(end.after).toBe(end.profit);
  });

  it('can be a loss', () => {
    const list = expenses(row('a', '2026-10-01', 5000, 'rent'));
    expect(monthProfit({ ...books, expenses: list }, '2026-10', ctx).profit).toBe(900000 - 300000 - 5000000);
  });

  it('a month that starts on the 26th takes its jobs, invoices and expenses by its own dates', () => {
    const list = expenses(row('a', '2026-11-28', 80), row('b', '2026-11-25', 7));
    const at = { currency, startDay: 26, today };
    const dec = monthProfit({ jobs, invoices, outs, expenses: list }, '2026-12', at);
    expect(dec).toMatchObject({ revenue: 400000 + 1500000 + 200000, parts: 60000 + 5000, otherExpenses: 80000 });
    expect(monthProfit({ jobs, invoices, outs, expenses: list }, '2026-11', at)).toMatchObject({ revenue: 1200000 + 300000, otherExpenses: 7000 });
  });

  it('gives the same revenue, parts and salaries as before for this month', () => {
    const now = new Date('2026-12-22T09:00:00Z');
    for (const startDay of [1, 26]) {
      const month = '2026-12'; // the running month for both start days
      const range = { currency, ...monthSpan(month, startDay) };
      const s = jobStats(jobs, { currency, timeZone: 'Asia/Kuwait', monthStart: startDay, now });
      const p = monthProfit(books, month, { currency, startDay, today });
      expect(p.revenue, String(startDay)).toBe(s.revenue + manualRevenue(invoices, range));
      expect(p.parts).toBe(partsMoney({ jobs, invoices, outs }, range).cost);
      expect(p.money).toEqual(partsMoney({ jobs, invoices, outs }, range));
      expect(p.payroll).toBe(payrollMonth(people, month, { startDay, today }).counted);
    }
  });

  it('a company with nothing yet is at zero', () => {
    expect(monthProfit({}, '2026-12', ctx)).toMatchObject({ revenue: 0, parts: 0, payroll: 0, marketing: 0, otherExpenses: 0, profit: 0, after: 0 });
  });
});

describe('the first month with anything in it', () => {
  it('is the oldest job, invoice, stock taken out, salary or expense', () => {
    expect(firstMonthWithMoney({})).toBeNull();
    expect(firstMonthWithMoney({ jobs })).toBe('2026-10');
    expect(firstMonthWithMoney({ jobs, people })).toBe('2026-09');
    expect(firstMonthWithMoney({ jobs, people, outs: [{ id: 'o3', kind: 'out', cost: 5, moved_on: '2026-08-31' }] })).toBe('2026-08');
    expect(firstMonthWithMoney({ jobs, people, firstExpense: '2024-02-29' })).toBe('2024-02');
    expect(firstMonthWithMoney({ jobs: [job(9, '2026-11-28', 1)] }, 26)).toBe('2026-12');
  });
  it('leaves out invoices that do not count', () => {
    expect(firstMonthWithMoney({ invoices: [invoice(1, '2026-01-01', 5, { status: 'void' }), invoice(2, '2026-02-01', 5, { job_id: 'x' }), invoice(3, '2026-03-01', 5)] })).toBe('2026-03');
  });
});
