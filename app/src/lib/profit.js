// The profit of one company month, line by line. The Dashboard shows it for any month; Reports will use it too.
//
// profit = revenue - parts - payroll - marketing - other expenses
//
//   revenue        Done jobs (by the day they were done) and invoices made without a job (by their date)
//   parts          parts on Done jobs, parts sold on invoices without a job, stock taken out without a job
//   payroll        each salary on the day it comes off (see payroll.js)
//   marketing      expenses in the Marketing category, on their date (see expenses.js)
//   otherExpenses  every other expense, on its date
//
// Every line belongs to the month its date is in, so entering something for a past month changes that
// month and no other. Salaries and expenses with a date that has not arrived yet are "still to come".
import { expensesMonth } from './expenses.js';
import { manualRevenue } from './invoices.js';
import { jobMoney } from './jobs.js';
import { monthlyProfit } from './money.js';
import { monthOf, monthSpan } from './months.js';
import { partsMoney } from './parts.js';
import { firstMonthOf, payrollMonth } from './payroll.js';

/**
 * jobs, invoices, outs, people and expenses can hold other months too: only what belongs to this month counts.
 * Returns the five lines and the profit in minor units, and
 *   later   what is still to come off, per line: { payroll, marketing, otherExpenses }, each { coming, nextOn, lastOn }
 *   after   the profit when everything that is still to come has come off
 *   money   the parts of this month (see partsMoney)
 */
export function monthProfit({ jobs = [], invoices = [], outs = [], people = [], expenses = [] }, month, { currency, startDay = 1, today }) {
  const range = { currency, ...monthSpan(month, startDay) };
  let revenue = manualRevenue(invoices, range);
  for (const j of jobs) {
    if (j.status === 'completed' && j.done_on && j.done_on >= range.first && j.done_on <= range.last) revenue += jobMoney(j, currency).charge;
  }
  const money = partsMoney({ jobs, invoices, outs }, range);
  const salaries = payrollMonth(people, month, { startDay, today });
  const spent = expensesMonth(expenses, month, { startDay, today });

  const lines = { revenue, parts: money.cost, payroll: salaries.counted, marketing: spent.marketing.counted, otherExpenses: spent.other.counted };
  const profit = monthlyProfit(lines);
  return {
    month,
    ...lines,
    profit,
    later: {
      payroll: { coming: salaries.coming, nextOn: salaries.nextOff, lastOn: salaries.lastOff },
      marketing: spent.marketing,
      otherExpenses: spent.other,
    },
    after: profit - salaries.coming - spent.coming,
    money,
  };
}

/** The first month with anything in it, or null. firstExpense: the date of the oldest expense, or null. */
export function firstMonthWithMoney({ jobs = [], invoices = [], outs = [], people = [], firstExpense = null }, startDay = 1) {
  const days = [
    ...jobs.filter((j) => j.done_on).map((j) => j.done_on),
    ...invoices.filter((i) => !i.job_id && i.status === 'issued' && i.counts_in_profit !== false).map((i) => i.issued_on),
    ...outs.map((m) => m.moved_on),
    ...(firstExpense ? [firstExpense] : []),
  ];
  const months = [...days.map((day) => monthOf(day, startDay)), ...people.map(firstMonthOf)];
  return months.length ? months.reduce((a, b) => (a < b ? a : b)) : null;
}
