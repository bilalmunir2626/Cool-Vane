import { describe, it, expect } from 'vitest';
import { MAX_DAY_COLUMNS, MAX_MONTH_COLUMNS, chartColumns, checkDates, periodBefore, periodDates, periodFromUrl, periodOfMonth, periodToUrl, wholeMonths } from './periods.js';
import { daysBetween } from './invoices.js';
import { addDays } from './time.js';

const today = '2026-12-22'; // a Tuesday
const kuwait = { today, startDay: 1, country: 'KW' };
const at26 = { ...kuwait, startDay: 26 };

describe('the quick choices', () => {
  it('give the right dates for a normal month', () => {
    expect(periodDates('today', kuwait)).toEqual({ from: today, to: today });
    expect(periodDates('month', kuwait)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodDates('lastMonth', kuwait)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodDates('year', kuwait)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('start the week on the day of the country', () => {
    expect(periodDates('week', kuwait)).toEqual({ from: '2026-12-19', to: '2026-12-25' }); // Saturday
    expect(periodDates('week', { ...kuwait, country: 'SA' })).toEqual({ from: '2026-12-20', to: '2026-12-26' }); // Sunday
    expect(periodDates('week', { ...kuwait, country: 'AE' })).toEqual({ from: '2026-12-21', to: '2026-12-27' }); // Monday
  });

  it('follow a month that starts on another day', () => {
    expect(periodDates('month', at26)).toEqual({ from: '2026-11-26', to: '2026-12-25' });
    expect(periodDates('lastMonth', at26)).toEqual({ from: '2026-10-26', to: '2026-11-25' });
    expect(periodDates('year', at26)).toEqual({ from: '2025-12-26', to: '2026-12-25' });
    // On the 28th the company's January has begun, and with it its new year.
    expect(periodDates('month', { ...at26, today: '2026-12-28' })).toEqual({ from: '2026-12-26', to: '2027-01-25' });
    expect(periodDates('year', { ...at26, today: '2026-12-28' })).toEqual({ from: '2026-12-26', to: '2027-12-25' });
    // Start day 5: the first days of January still belong to December of last year.
    expect(periodDates('year', { ...kuwait, startDay: 5, today: '2027-01-03' })).toEqual({ from: '2026-01-05', to: '2027-01-04' });
  });

  it('work in January and in a leap year', () => {
    expect(periodDates('lastMonth', { ...kuwait, today: '2027-01-10' })).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodDates('month', { ...kuwait, today: '2028-02-29' })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('two typed dates', () => {
  const ctx = { today };
  it('are used as they are when they are right', () => {
    expect(checkDates({ from: '2026-11-10', to: '2026-12-03' }, ctx)).toEqual({ from: '2026-11-10', to: '2026-12-03' });
    expect(checkDates({ from: today, to: today }, ctx)).toEqual({ from: today, to: today });
  });
  it('are refused when they are empty, not a date, the wrong way round or too far away', () => {
    expect(checkDates({ from: '', to: '' }, ctx).errors).toEqual({ from: 'errors.required', to: 'errors.required' });
    expect(checkDates({ from: '2026-02-30', to: today }, ctx).errors).toEqual({ from: 'errors.invalidDate' });
    expect(checkDates({ from: '2026-12-10', to: '2026-12-09' }, ctx).errors).toEqual({ to: 'reports.dates.endBeforeStart' });
    expect(checkDates({ from: '1999-12-31', to: today }, ctx).errors).toEqual({ from: 'reports.dates.outOfReach' });
    expect(checkDates({ from: today, to: '2027-12-24' }, ctx).errors).toEqual({ to: 'reports.dates.outOfReach' });
    expect(checkDates({ from: today, to: '2027-12-23' }, ctx).errors).toBeUndefined();
  });
});

describe('a web address', () => {
  const ask = (text) => periodFromUrl(new URLSearchParams(text), kuwait);
  it('opens the period it names', () => {
    expect(ask('period=today')).toEqual({ period: 'today', from: today, to: today });
    expect(ask('from=2026-11-10&to=2026-12-03')).toEqual({ period: 'custom', from: '2026-11-10', to: '2026-12-03' });
    expect(ask('period=week&from=2026-11-10&to=2026-12-03').period).toBe('custom');
  });
  it('opens this month when it makes no sense', () => {
    const month = { period: 'month', from: '2026-12-01', to: '2026-12-31' };
    for (const text of ['', 'period=decade', 'period=custom', 'from=2026-12-10', 'from=2026-12-10&to=2026-12-01', 'from=x&to=y', 'from=2026-02-30&to=2026-03-01']) {
      expect(ask(text), text).toEqual(month);
    }
  });
  it('can be made again from the dates on screen', () => {
    for (const text of ['', 'period=today', 'period=week', 'period=lastMonth', 'period=year', 'from=2026-11-10&to=2026-12-03']) {
      expect(new URLSearchParams(periodToUrl(ask(text))).toString()).toBe(text);
    }
  });
});

describe('the link to the report of a month', () => {
  it('uses the quick choice where there is one', () => {
    expect(periodToUrl(periodOfMonth('2026-12', kuwait))).toEqual({});
    expect(periodToUrl(periodOfMonth('2026-11', kuwait))).toEqual({ period: 'lastMonth' });
    expect(periodToUrl(periodOfMonth('2026-10', kuwait))).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(periodToUrl(periodOfMonth('2026-10', at26))).toEqual({ from: '2026-09-26', to: '2026-10-25' });
  });

  it('opens exactly the dates of that month', () => {
    for (const ctx of [kuwait, at26, { ...kuwait, startDay: 5 }, { ...kuwait, startDay: 15 }, { ...kuwait, startDay: 28 }]) {
      for (const month of ['2026-12', '2026-11', '2026-10', '2025-12', '2024-02', '2000-01']) {
        const asked = periodOfMonth(month, ctx);
        expect(periodFromUrl(new URLSearchParams(periodToUrl(asked)), ctx)).toEqual(asked);
      }
    }
  });
});

describe('the period before', () => {
  const before = (from, to, ctx = kuwait) => periodBefore({ from, to }, ctx);

  it('of a finished month is the whole month before, however long it is', () => {
    expect(before('2026-11-01', '2026-11-30')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(before('2026-03-01', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(before('2026-10-26', '2026-11-25', at26)).toEqual({ from: '2026-09-26', to: '2026-10-25' });
  });
  it('of several whole months is as many months before', () => {
    expect(before('2026-09-01', '2026-11-30')).toEqual({ from: '2026-06-01', to: '2026-08-31' });
    expect(before('2025-01-01', '2025-12-31')).toEqual({ from: '2024-01-01', to: '2024-12-31' });
  });
  it('of a month or a year that is still running stops at the same day', () => {
    expect(before('2026-12-01', '2026-12-31')).toEqual({ from: '2026-11-01', to: '2026-11-22' });
    expect(before('2026-11-26', '2026-12-25', at26)).toEqual({ from: '2026-10-26', to: '2026-11-21' });
    expect(before('2026-01-01', '2026-12-31')).toEqual({ from: '2025-01-01', to: '2025-12-22' });
    // 31 March has no twin in February.
    expect(before('2026-03-01', '2026-04-30', { ...kuwait, today: '2026-03-31' })).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(before('2028-01-01', '2028-12-31', { ...kuwait, today: '2028-02-29' })).toEqual({ from: '2027-01-01', to: '2027-02-28' });
  });
  it('on the last day of the month is the whole month before', () => {
    expect(before('2026-12-01', '2026-12-31', { ...kuwait, today: '2026-12-31' })).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
  it('of any other dates is the same number of days right before', () => {
    expect(before('2026-11-10', '2026-11-19')).toEqual({ from: '2026-10-31', to: '2026-11-09' });
    expect(before(today, today)).toEqual({ from: '2026-12-21', to: '2026-12-21' });
  });
  it('of a week that is still running is the same days of the week before', () => {
    expect(before('2026-12-19', '2026-12-25')).toEqual({ from: '2026-12-12', to: '2026-12-15' });
  });
  it('is nothing when the dates have not started', () => {
    expect(before('2026-12-23', '2026-12-30')).toBeNull();
  });
  it('never touches the dates themselves and is never longer', () => {
    for (let i = 0; i < 400; i += 7) {
      for (const days of [0, 1, 6, 29, 30, 31, 59, 90, 364]) {
        for (const startDay of [1, 5, 26]) {
          const from = addDays('2025-11-20', i);
          const range = { from, to: addDays(from, days) };
          const b = periodBefore(range, { today, startDay });
          if (from > today) expect(b).toBeNull();
          else {
            expect(b.to < range.from, JSON.stringify({ range, b, startDay })).toBe(true);
            expect(b.from <= b.to).toBe(true);
            if (!wholeMonths(range, startDay)) expect(daysBetween(b.from, b.to)).toBe(Math.min(days, daysBetween(from, today)));
          }
        }
      }
    }
  });
});

describe('whole months', () => {
  it('are counted only when both ends fit', () => {
    expect(wholeMonths({ from: '2026-12-01', to: '2026-12-31' })).toBe(1);
    expect(wholeMonths({ from: '2026-01-01', to: '2026-12-31' })).toBe(12);
    expect(wholeMonths({ from: '2026-12-01', to: '2026-12-30' })).toBe(0);
    expect(wholeMonths({ from: '2026-12-02', to: '2026-12-31' })).toBe(0);
    expect(wholeMonths({ from: '2026-12-01', to: '2026-12-31' }, 26)).toBe(0);
    expect(wholeMonths({ from: '2026-11-26', to: '2026-12-25' }, 26)).toBe(1);
  });
});

describe('the columns of the chart', () => {
  it('are days for a week or a month', () => {
    const month = chartColumns({ from: '2026-12-01', to: '2026-12-31' });
    expect(month.unit).toBe('day');
    expect(month.columns).toHaveLength(31);
    expect(month.columns[30]).toEqual({ key: '2026-12-31', from: '2026-12-31', to: '2026-12-31' });
  });
  it('are none for one single day', () => {
    expect(chartColumns({ from: today, to: today })).toEqual({ unit: null, columns: [] });
  });
  it('are company months for longer dates, cut off at both ends', () => {
    const c = chartColumns({ from: '2026-10-15', to: '2026-12-10' });
    expect(c.unit).toBe('month');
    expect(c.columns).toEqual([
      { key: '2026-10', from: '2026-10-15', to: '2026-10-31' },
      { key: '2026-11', from: '2026-11-01', to: '2026-11-30' },
      { key: '2026-12', from: '2026-12-01', to: '2026-12-10' },
    ]);
    const own = chartColumns({ from: '2025-12-26', to: '2026-12-25' }, 26);
    expect(own.columns).toHaveLength(12);
    expect(own.columns[0]).toEqual({ key: '2026-01', from: '2025-12-26', to: '2026-01-25' });
    expect(own.columns[11]).toEqual({ key: '2026-12', from: '2026-11-26', to: '2026-12-25' });
  });
  it('are years for many years', () => {
    const c = chartColumns({ from: '2020-06-15', to: '2026-12-31' });
    expect(c.unit).toBe('year');
    expect(c.columns.map((x) => x.key)).toEqual(['2020', '2021', '2022', '2023', '2024', '2025', '2026']);
    expect(c.columns[0]).toEqual({ key: '2020', from: '2020-06-15', to: '2020-12-31' });
    expect(c.columns[6]).toEqual({ key: '2026', from: '2026-01-01', to: '2026-12-31' });
  });
  it('always cover every day once, and are never too many', () => {
    for (const startDay of [1, 9, 16, 28]) {
      for (const days of [1, 2, 30, 44, 45, 46, 200, 365, 1095, 1130, 3000, 9000]) {
        const range = { from: '2001-03-07', to: addDays('2001-03-07', days) };
        const { columns } = chartColumns(range, startDay);
        expect(columns[0].from).toBe(range.from);
        expect(columns[columns.length - 1].to).toBe(range.to);
        columns.slice(1).forEach((c, i) => expect(c.from).toBe(addDays(columns[i].to, 1)));
        expect(columns.length).toBeLessThanOrEqual(Math.max(MAX_DAY_COLUMNS, MAX_MONTH_COLUMNS));
        expect(new Set(columns.map((c) => c.key)).size).toBe(columns.length);
      }
    }
  });
});
