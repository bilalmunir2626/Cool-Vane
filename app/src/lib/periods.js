// The dates of a report: the quick choices, any two dates, the period before it, and the columns of its chart.
//
// Days are "YYYY-MM-DD" on the company's own calendar, and both ends are always included.
// "This month" is the company's month (see months.js): with a month that starts on the 26th it is
// 26 Nov to 25 Dec here too, so a report of one month shows the same profit as the Dashboard.
import { isDateKey, startOfWeek, weekStartDay } from './dispatch.js';
import { FIRST_DAY, MAX_DAYS_AHEAD } from './expenses.js';
import { daysBetween } from './invoices.js';
import { addMonths, monthOf, monthSpan, monthsBetween } from './months.js';
import { addDays } from './time.js';

export const PERIODS = ['today', 'week', 'month', 'lastMonth', 'year', 'custom'];
export const DEFAULT_PERIOD = 'month';

/** The first and the last day a report can have. An expense can be dated up to a year ahead, so a report can be too. */
export const reportLimits = (today) => ({ min: FIRST_DAY, max: addDays(today, MAX_DAYS_AHEAD) });

/** The dates of a quick choice: { from, to }. "This year" is the twelve company months of this year. */
export function periodDates(period, { today, startDay = 1, country }) {
  const month = monthOf(today, startDay);
  const months = (first, last) => ({ from: monthSpan(first, startDay).first, to: monthSpan(last, startDay).last });
  if (period === 'today') return { from: today, to: today };
  if (period === 'week') {
    const from = startOfWeek(today, weekStartDay(country));
    return { from, to: addDays(from, 6) };
  }
  if (period === 'lastMonth') return months(addMonths(month, -1), addMonths(month, -1));
  if (period === 'year') return months(`${month.slice(0, 4)}-01`, `${month.slice(0, 4)}-12`);
  return months(month, month);
}

/** Checks two typed dates. Returns { errors } (translation keys) or { from, to }. */
export function checkDates({ from, to }, { today }) {
  const { min, max } = reportLimits(today);
  const errors = {};
  const check = (key, value) => {
    if (!value) errors[key] = 'errors.required';
    else if (!isDateKey(value)) errors[key] = 'errors.invalidDate';
    else if (value < min || value > max) errors[key] = 'reports.dates.outOfReach';
  };
  check('from', from);
  check('to', to);
  if (!errors.from && !errors.to && to < from) errors.to = 'reports.dates.endBeforeStart';
  return Object.keys(errors).length ? { errors } : { from, to };
}

/** What a web address asks for: ?period=week, or ?from=2026-12-01&to=2026-12-15. Anything else is this month. */
export function periodFromUrl(params, ctx) {
  const typed = checkDates({ from: params.get('from'), to: params.get('to') }, ctx);
  if (!typed.errors) return { period: 'custom', ...typed };
  const asked = params.get('period');
  const period = PERIODS.includes(asked) && asked !== 'custom' ? asked : DEFAULT_PERIOD;
  return { period, ...periodDates(period, ctx) };
}

/** The other way around: what stands in the address for these dates. Nothing for this month. */
export function periodToUrl({ period, from, to }) {
  if (period === 'custom') return { from, to };
  return period === DEFAULT_PERIOD ? {} : { period };
}

/** The report of one company month, for a link to it: periodToUrl(periodOfMonth('2026-11', ctx)). */
export function periodOfMonth(month, { today, startDay = 1 }) {
  const now = monthOf(today, startDay);
  const { first, last } = monthSpan(month, startDay);
  const { min } = reportLimits(today);
  const quick = { [now]: 'month', [addMonths(now, -1)]: 'lastMonth' }[month];
  return { period: quick || 'custom', from: first < min ? min : first, to: last };
}

/** How many whole company months these dates are, or 0 when they are not whole months. */
export function wholeMonths({ from, to }, startDay = 1) {
  const first = monthOf(from, startDay);
  const last = monthOf(to, startDay);
  const whole = monthSpan(first, startDay).first === from && monthSpan(last, startDay).last === to;
  return whole ? monthsBetween(first, last) + 1 : 0;
}

/**
 * The period to compare with: { from, to }, or null when these dates have not started yet.
 *
 * Whole months are compared with the same number of months before them, anything else with the same number of
 * days right before it. A period that is still running is compared with the same part of the one before
 * (1 to 22 December with 1 to 22 November). Against all of it, every new month would look bad.
 */
export function periodBefore({ from, to }, { today, startDay = 1 }) {
  if (from > today) return null;
  const running = today < to;
  const months = wholeMonths({ from, to }, startDay);
  if (months === 0) {
    const start = addDays(from, -(daysBetween(from, to) + 1));
    return { from: start, to: running ? addDays(start, daysBetween(from, today)) : addDays(from, -1) };
  }
  const start = monthSpan(addMonths(monthOf(from, startDay), -months), startDay).first;
  if (!running) return { from: start, to: addDays(from, -1) };
  const now = monthOf(today, startDay);
  const then = monthSpan(addMonths(now, -months), startDay);
  const sameDay = addDays(then.first, daysBetween(monthSpan(now, startDay).first, today));
  return { from: start, to: sameDay < then.last ? sameDay : then.last };
}

// ---------- The columns of the chart ----------

/** Up to this many days the chart has a column for each day. More than that, one for each month. */
export const MAX_DAY_COLUMNS = 45;
/** More months than this, and it has a column for each year. */
export const MAX_MONTH_COLUMNS = 36;

/**
 * { unit: 'day' | 'month' | 'year' | null, columns: [{ key, from, to }] }.
 * key: the day, the company month ("2026-12") or its year. The first and last column can be only a part of
 * their month: from and to never go past the dates of the report. One single day needs no chart (unit null).
 */
export function chartColumns({ from, to }, startDay = 1) {
  const days = daysBetween(from, to) + 1;
  if (days < 2) return { unit: null, columns: [] };
  if (days <= MAX_DAY_COLUMNS) {
    return {
      unit: 'day',
      columns: Array.from({ length: days }, (_, i) => {
        const day = addDays(from, i);
        return { key: day, from: day, to: day };
      }),
    };
  }
  const columns = [];
  const last = monthOf(to, startDay);
  const byYear = monthsBetween(monthOf(from, startDay), last) + 1 > MAX_MONTH_COLUMNS;
  for (let month = monthOf(from, startDay); month <= last; month = addMonths(month, 1)) {
    const span = monthSpan(month, startDay);
    const key = byYear ? month.slice(0, 4) : month;
    const end = span.last < to ? span.last : to;
    const column = columns[columns.length - 1];
    if (column?.key === key) column.to = end;
    else columns.push({ key, from: span.first > from ? span.first : from, to: end });
  }
  return { unit: byYear ? 'year' : 'month', columns };
}
