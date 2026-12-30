import { describe, it, expect, vi } from 'vitest';
import {
  CATEGORIES,
  buildExpenses,
  byCategory,
  changedMonths,
  compareWithLast,
  emptyExpenseForm,
  expenseToForm,
  expenseToRow,
  expensesMonth,
  findSame,
  groupByDay,
  matchesExpense,
  monthChoices,
  monthTotals,
  newId,
  recentPayees,
  startDate,
  trendMonths,
  validateExpense,
  whenItCounts,
} from './expenses.js';
import { addDays, todayKey } from './time.js';

const KWD = 'KWD';
const today = '2026-12-22';
const ctx = { startDay: 1, today };
let n = 0;
const exp = (spentOn, amount, category = 'fuel', extra = {}) => ({
  id: `e${String((n += 1)).padStart(4, '0')}`,
  spentOn,
  amount,
  category,
  source: null,
  paidTo: '',
  note: '',
  createdAt: '',
  updatedAt: '',
  ...extra,
});

describe('which month an expense comes off', () => {
  it('dated last month, last month goes down and this month stays as it is', () => {
    const list = [exp('2026-11-20', 80000)];
    expect(expensesMonth(list, '2026-11', ctx).counted).toBe(80000);
    expect(expensesMonth(list, '2026-12', ctx).counted).toBe(0);
    expect(whenItCounts('2026-11-20', ctx)).toEqual({ month: '2026-11', when: 'past' });
  });

  it('today is this month, a year ago is that month of last year', () => {
    expect(whenItCounts(today, ctx)).toEqual({ month: '2026-12', when: 'now' });
    expect(whenItCounts('2025-12-22', ctx)).toEqual({ month: '2025-12', when: 'past' });
  });

  it('the first and the last day of a month are both in it', () => {
    const list = [exp('2026-11-01', 1000), exp('2026-11-30', 2000), exp('2026-10-31', 4000), exp('2026-12-01', 8000)];
    expect(expensesMonth(list, '2026-11', ctx).counted).toBe(3000);
    expect(expensesMonth(list, '2026-10', ctx).counted).toBe(4000);
    expect(expensesMonth(list, '2026-12', ctx).counted).toBe(8000);
  });

  it('29 February counts in February of a leap year', () => {
    const later = { startDay: 1, today: '2028-03-05' };
    expect(expensesMonth([exp('2028-02-29', 500)], '2028-02', later).counted).toBe(500);
    expect(expensesMonth([exp('2028-02-29', 500)], '2028-03', later).counted).toBe(0);
  });

  it('a month that starts on the 26th: 28 November is in December', () => {
    const list = [exp('2026-11-25', 1000), exp('2026-11-26', 2000), exp('2026-11-28', 4000), exp('2026-12-25', 8000), exp('2026-12-26', 16000)];
    const at = { startDay: 26, today: '2026-12-31' };
    expect(expensesMonth(list, '2026-11', at).counted).toBe(1000);
    expect(expensesMonth(list, '2026-12', at).counted).toBe(14000);
    expect(expensesMonth(list, '2027-01', at).counted).toBe(16000);
    expect(whenItCounts('2026-11-28', { startDay: 26, today })).toEqual({ month: '2026-12', when: 'now' });
  });

  it('a month that starts on the 5th: 3 December is still in November', () => {
    expect(whenItCounts('2026-12-03', { startDay: 5, today })).toEqual({ month: '2026-11', when: 'past' });
  });

  it('every day of three years is in exactly one month, for every start day', () => {
    for (const startDay of [1, 2, 15, 16, 26, 28]) {
      for (let day = '2027-01-01', i = 0; i < 1100; i += 1, day = addDays(day, 1)) {
        const { month } = whenItCounts(day, { startDay, today: '2030-12-31' });
        const found = expensesMonth([exp(day, 7)], month, { startDay, today: '2030-12-31' });
        expect(found.counted, `${day} from day ${startDay}`).toBe(7);
      }
    }
  });

  it('11:30 PM in Kuwait on the last day is still that month, wherever the owner is', () => {
    const now = new Date('2026-11-30T20:30:00Z');
    expect(todayKey('Asia/Kuwait', now)).toBe('2026-11-30');
    expect(whenItCounts('2026-11-30', { startDay: 1, today: todayKey('Asia/Kuwait', now) })).toEqual({ month: '2026-11', when: 'now' });
  });
});

describe('a date that has not arrived yet', () => {
  const list = [exp('2026-12-28', 300000, 'rent'), exp('2026-12-25', 20000, 'marketing'), exp('2026-12-10', 50000, 'fuel'), exp('2027-01-05', 9000)];
  it('is still to come, and comes off on that day', () => {
    const now = expensesMonth(list, '2026-12', ctx);
    expect(now).toMatchObject({ total: 370000, counted: 50000, coming: 320000, nextOn: '2026-12-25', lastOn: '2026-12-28' });
    expect(now.marketing).toEqual({ total: 20000, counted: 0, coming: 20000, nextOn: '2026-12-25', lastOn: '2026-12-25' });
    expect(now.other).toEqual({ total: 350000, counted: 50000, coming: 300000, nextOn: '2026-12-28', lastOn: '2026-12-28' });
    const on28 = expensesMonth(list, '2026-12', { startDay: 1, today: '2026-12-28' });
    expect(on28).toMatchObject({ counted: 370000, coming: 0, nextOn: null, lastOn: null });
  });
  it('next month it is in next month', () => {
    expect(whenItCounts('2027-01-05', ctx)).toEqual({ month: '2027-01', when: 'later' });
    expect(expensesMonth(list, '2027-01', ctx)).toMatchObject({ total: 9000, counted: 0, coming: 9000 });
  });
});

describe('marketing has its own line, everything else is in other expenses', () => {
  it('your own categories are other expenses, and nothing is counted twice', () => {
    const own = '11111111-1111-4111-8111-111111111111';
    const list = [...CATEGORIES.map((c, i) => exp('2026-12-01', 10 ** Math.min(i, 9), c)), exp('2026-12-02', 5, own)];
    const m = expensesMonth(list, '2026-12', ctx);
    expect(m.marketing.counted).toBe(list.find((e) => e.category === 'marketing').amount);
    expect(m.marketing.counted + m.other.counted).toBe(m.counted);
    expect(m.counted).toBe(list.reduce((sum, e) => sum + e.amount, 0));
  });
  it('a month with nothing in it is zero', () => {
    expect(expensesMonth([], '2026-12', ctx)).toMatchObject({ rows: [], total: 0, counted: 0, coming: 0 });
  });
});

describe('what a change does to the profit', () => {
  const nov = exp('2026-11-20', 80000);
  it('a new expense takes its amount off its month', () => {
    expect(changedMonths(null, nov, ctx)).toEqual([{ month: '2026-11', from: 0, to: 80000 }]);
  });
  it('a new date moves it from one month to the other', () => {
    expect(changedMonths(nov, { ...nov, spentOn: '2026-12-02' }, ctx)).toEqual([
      { month: '2026-11', from: 80000, to: 0 },
      { month: '2026-12', from: 0, to: 80000 },
    ]);
  });
  it('a new date in the same month, a new note or nothing at all changes no profit', () => {
    expect(changedMonths(nov, { ...nov, spentOn: '2026-11-02', note: 'x' }, ctx)).toEqual([]);
    expect(changedMonths(nov, nov, ctx)).toEqual([]);
  });
  it('a new amount changes its month only', () => {
    expect(changedMonths(nov, { ...nov, amount: 90000 }, ctx)).toEqual([{ month: '2026-11', from: 80000, to: 90000 }]);
  });
  it('deleting gives the month its profit back', () => {
    expect(changedMonths(nov, null, ctx)).toEqual([{ month: '2026-11', from: 80000, to: 0 }]);
  });
  it('what is still to come changes no profit yet, but moving it to today does', () => {
    const later = exp('2026-12-28', 300000);
    expect(changedMonths(null, later, ctx)).toEqual([]);
    expect(changedMonths(later, null, ctx)).toEqual([]);
    expect(changedMonths(later, { ...later, spentOn: today }, ctx)).toEqual([{ month: '2026-12', from: 0, to: 300000 }]);
    expect(changedMonths(nov, { ...nov, spentOn: '2027-01-05' }, ctx)).toEqual([{ month: '2026-11', from: 80000, to: 0 }]);
  });
});

describe('the small chart', () => {
  it('shows the last six months, and stays still while you go through them', () => {
    const last = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
    for (const month of last) expect(trendMonths(month, '2026-12'), month).toEqual(last);
    expect(trendMonths('2026-06', '2026-12')).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    expect(trendMonths('2026-01', '2026-12')).toEqual(trendMonths('2026-06', '2026-12'));
    expect(trendMonths('2025-12', '2026-12')[5]).toBe('2025-12');
  });
  it('ends with the month on screen when that month is still to come', () => {
    expect(trendMonths('2027-02', '2026-12')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });
  it('adds up each month, with a zero for a month without expenses', () => {
    const list = [exp('2026-10-31', 100), exp('2026-11-01', 20), exp('2026-11-30', 3), exp('2026-12-28', 4000)];
    expect(monthTotals(list, ['2026-09', '2026-10', '2026-11', '2026-12'])).toEqual([
      { month: '2026-09', total: 0 },
      { month: '2026-10', total: 100 },
      { month: '2026-11', total: 23 },
      { month: '2026-12', total: 4000 },
    ]);
  });
});

describe('compared with the month before', () => {
  const list = [exp('2026-11-10', 1000), exp('2026-11-22', 200), exp('2026-11-23', 5000), exp('2026-12-01', 1500), exp('2026-12-28', 9000), exp('2026-10-05', 700)];
  it('a running month is compared with the same days of the month before', () => {
    expect(compareWithLast(list, '2026-12', ctx)).toEqual({ diff: 300, running: true });
  });
  it('a finished month is compared with the whole month before', () => {
    expect(compareWithLast(list, '2026-11', ctx)).toEqual({ diff: 5500, running: false });
  });
  it('says nothing when there is nothing to compare with, or the month has not started', () => {
    expect(compareWithLast(list, '2026-10', ctx)).toBeNull();
    expect(compareWithLast(list, '2027-01', ctx)).toBeNull();
    expect(compareWithLast([], '2026-12', ctx)).toBeNull();
  });
  it('30 March is compared with the whole of February, which is shorter', () => {
    const l = [exp('2026-02-28', 400), exp('2026-03-01', 100)];
    expect(compareWithLast(l, '2026-03', { startDay: 1, today: '2026-03-30' })).toEqual({ diff: -300, running: true });
  });
  it('the last day of a month counts as a finished month', () => {
    const l = [exp('2026-01-31', 400), exp('2026-02-01', 100)];
    expect(compareWithLast(l, '2026-02', { startDay: 1, today: '2026-02-28' })).toEqual({ diff: -300, running: false });
  });
});

describe('where the money went', () => {
  it('ranks the categories and adds up to the total', () => {
    const list = [exp(today, 100, 'fuel'), exp(today, 700, 'rent'), exp(today, 200, 'fuel')];
    expect(byCategory(list)).toEqual([
      { category: 'rent', amount: 700, count: 1, share: 0.7 },
      { category: 'fuel', amount: 300, count: 2, share: 0.3 },
    ]);
    expect(byCategory([])).toEqual([]);
  });
  it('the same amounts keep a fixed order', () => {
    const list = [exp(today, 5, 'other'), exp(today, 5, 'fuel'), exp(today, 5, 'rent')];
    expect(byCategory(list).map((c) => c.category)).toEqual(['rent', 'fuel', 'other']);
    expect(byCategory([...list].reverse()).map((c) => c.category)).toEqual(['rent', 'fuel', 'other']);
  });
});

describe('the list', () => {
  it('reads the database rows, newest day first, and the last one added first on the same day', () => {
    const rows = [
      { id: 'a', spent_on: '2026-12-01', amount: 12.5, category: 'fuel', lead_source: null, paid_to: null, note: null, created_at: '2026-12-01T08:00:00Z', updated_at: 'v1' },
      { id: 'b', spent_on: '2026-12-22', amount: '0.001', category: 'marketing', lead_source: 'google', paid_to: 'Google', note: 'Ads', created_at: '2026-12-22T08:00:00Z', created_by: 'sara', updated_at: 'v2' },
      { id: 'c', spent_on: '2026-12-01', amount: 99999999999, category: 'rent', lead_source: null, paid_to: 'X', note: null, created_at: '2026-12-01T09:00:00Z', updated_at: 'v3' },
    ];
    const list = buildExpenses(rows, KWD);
    expect(list.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    expect(list.map((e) => e.amount)).toEqual([1, 99999999999000, 12500]);
    expect(list[0]).toEqual({ id: 'b', spentOn: '2026-12-22', amount: 1, category: 'marketing', source: 'google', paidTo: 'Google', note: 'Ads', createdAt: '2026-12-22T08:00:00Z', createdBy: 'sara', updatedAt: 'v2' });
    expect(list[2]).toMatchObject({ source: null, paidTo: '', note: '', createdBy: null });
  });

  it('groups by day, with the total of the whole day even when a page ends in the middle of it', () => {
    const list = [exp('2026-12-22', 1), exp('2026-12-20', 10), exp('2026-12-20', 20), exp('2026-12-20', 30)];
    const page = groupByDay(list.slice(0, 3), list);
    expect(page.map((g) => [g.day, g.total, g.rows.length])).toEqual([
      ['2026-12-22', 1, 1],
      ['2026-12-20', 60, 2],
    ]);
    expect(groupByDay([])).toEqual([]);
  });

  it('finds an expense by who was paid, note, category name or amount', () => {
    const e = exp(today, 25500, 'fuel', { paidTo: 'KNPC Station', note: 'فاتورة الشاحنة' });
    const names = ['Fuel', 'وقود'];
    for (const q of ['', '  ', 'knpc', 'الشاحنه', 'fuel', 'وقود', '25', '25.5', '25.500', '٢٥٫٥', ' 25 ']) expect(matchesExpense(e, q, KWD, names), q).toBe(true);
    for (const q of ['rent', '5.5', '26', '25.6', '-25', '.', 'x25']) expect(matchesExpense(e, q, KWD, names), q).toBe(false);
    expect(matchesExpense(exp(today, 1234500), '1,234', KWD)).toBe(true);
  });

  it('notices the same receipt entered twice', () => {
    const list = [exp(today, 25500, 'fuel')];
    expect(findSame(list, { spentOn: today, amount: 25500, category: 'fuel' })).toBe(list[0]);
    expect(findSame(list, { spentOn: today, amount: 25500, category: 'fuel' }, list[0].id)).toBeNull();
    expect(findSame(list, { spentOn: today, amount: 25501, category: 'fuel' })).toBeNull();
    expect(findSame(list, { spentOn: '2026-12-21', amount: 25500, category: 'fuel' })).toBeNull();
    expect(findSame(list, { spentOn: today, amount: 25500, category: 'tools' })).toBeNull();
  });

  it('offers the names paid before in this category, once each, the latest first', () => {
    const list = [
      exp('2026-12-20', 1, 'fuel', { paidTo: 'KNPC' }),
      exp('2026-12-18', 1, 'fuel', { paidTo: 'Oula' }),
      exp('2026-12-17', 1, 'rent', { paidTo: 'Al Ahli' }),
      exp('2026-12-16', 1, 'fuel', { paidTo: 'knpc ' }),
      exp('2026-12-15', 1, 'fuel'),
      exp('2026-12-14', 1, 'fuel', { paidTo: 'Alfa' }),
    ];
    expect(recentPayees(list, 'fuel')).toEqual(['KNPC', 'Oula', 'Alfa']);
    expect(recentPayees(list, 'fuel', 2)).toEqual(['KNPC', 'Oula']);
    expect(recentPayees(list, '')).toEqual([]);
  });

  it('the month list goes a year back, further when there are older expenses, and ahead when some are still to come', () => {
    expect(monthChoices({ first: null, last: null }, '2026-12')).toEqual({ from: '2026-01', to: '2026-12' });
    expect(monthChoices({ first: '2026-10-01', last: today }, '2026-12')).toEqual({ from: '2026-01', to: '2026-12' });
    expect(monthChoices({ first: '2024-03-09', last: '2027-02-01' }, '2026-12')).toEqual({ from: '2024-03', to: '2027-02' });
    expect(monthChoices({ first: '2024-03-28', last: '2026-12-27' }, '2026-12', 26)).toEqual({ from: '2024-04', to: '2027-01' });
  });
});

describe('the form', () => {
  const form = (extra = {}) => ({ ...emptyExpenseForm(today), amount: '25.5', category: 'fuel', ...extra });
  const check = (extra = {}, options = {}) => validateExpense(form(extra), { currency: KWD, today, ...options });

  it('starts with today, or with a day of the month on screen', () => {
    expect(startDate('2026-12', ctx)).toBe(today);
    expect(startDate('2026-11', ctx)).toBe('2026-11-30');
    expect(startDate('2027-01', ctx)).toBe('2027-01-01');
    expect(startDate('2026-11', { startDay: 26, today })).toBe('2026-11-25');
  });

  it('accepts a good form and tidies the texts', () => {
    expect(check({ paidTo: '  KNPC   Station ', note: ' Van 3 ' }).expense).toEqual({ amount: 25500, category: 'fuel', source: null, spentOn: today, paidTo: 'KNPC Station', note: 'Van 3' });
  });

  it('refuses a missing, zero, negative, huge or half-typed amount', () => {
    expect(check({ amount: '' }).errors).toEqual({ amount: 'errors.required' });
    expect(check({ amount: '   ' }).errors).toEqual({ amount: 'errors.required' });
    for (const amount of ['0', '0.000', '-5', 'abc', '1.2345', '1..2', '.', '100000000000']) expect(check({ amount }).errors, amount).toEqual({ amount: 'errors.invalidAmount' });
    expect(check({ amount: '99999999999' }).expense.amount).toBe(99999999999000);
    expect(check({ amount: '0.001' }).expense.amount).toBe(1);
  });

  it('reads Arabic digits and thousands, and keeps to the decimals of the currency', () => {
    expect(check({ amount: '١٢٫٥' }).expense.amount).toBe(12500);
    expect(check({ amount: '1,250.750' }).expense.amount).toBe(1250750);
    expect(check({ amount: '12.75' }, { currency: 'SAR' }).expense.amount).toBe(1275);
    expect(check({ amount: '12.755' }, { currency: 'SAR' }).errors).toEqual({ amount: 'errors.invalidAmount' });
    expect(check({ amount: '1500' }, { currency: 'IQD' }).expense.amount).toBe(1500);
    expect(check({ amount: '1500.5' }, { currency: 'IQD' }).errors).toEqual({ amount: 'errors.invalidAmount' });
  });

  it('needs a real date, from 2000 to a year from today', () => {
    expect(check({ spentOn: '' }).errors).toEqual({ spentOn: 'errors.required' });
    for (const spentOn of ['2026-02-30', '2025-02-29', '22/12/2026', '1999-12-31', '0026-12-01']) expect(check({ spentOn }).errors, spentOn).toEqual({ spentOn: 'errors.invalidDate' });
    for (const spentOn of ['2000-01-01', '2028-02-29', '2026-11-20', '2027-12-23']) {
      const at = spentOn === '2028-02-29' ? '2028-03-01' : today;
      expect(check({ spentOn }, { today: at }).expense?.spentOn, spentOn).toBe(spentOn);
    }
    expect(check({ spentOn: '2027-12-24' }).errors).toEqual({ spentOn: 'expenses.errors.tooFar' });
    expect(check({ spentOn: '20266-12-01' }).errors).toEqual({ spentOn: 'errors.invalidDate' });
  });

  it('needs a category that exists: a built-in one, one of your own, or the one it already had', () => {
    const own = { kind: 'expense_category', id: 'own-1' };
    const source = { kind: 'lead_source', id: 'src-1' };
    expect(check({ category: '' }).errors).toEqual({ category: 'expenses.errors.category' });
    expect(check({ category: 'own-1' }).errors).toEqual({ category: 'errors.invalidOption' });
    expect(check({ category: 'own-1' }, { custom: [own] }).expense.category).toBe('own-1');
    expect(check({ category: 'src-1' }, { custom: [source] }).errors).toEqual({ category: 'errors.invalidOption' });
    expect(check({ category: 'own-1' }, { old: { category: 'own-1' } }).expense.category).toBe('own-1');
    for (const category of CATEGORIES) expect(check({ category }).expense.category).toBe(category);
  });

  it('keeps the lead source for marketing only', () => {
    expect(check({ category: 'marketing', source: 'instagram' }).expense.source).toBe('instagram');
    expect(check({ category: 'fuel', source: 'instagram' }).expense.source).toBeNull();
    expect(check({ category: 'marketing', source: '' }).expense.source).toBeNull();
    expect(check({ category: 'marketing', source: 'nope' }).errors).toEqual({ source: 'errors.invalidOption' });
    expect(check({ category: 'marketing', source: 'src-1' }, { custom: [{ kind: 'lead_source', id: 'src-1' }] }).expense.source).toBe('src-1');
    expect(check({ category: 'marketing', source: 'gone' }, { old: { source: 'gone' } }).expense.source).toBe('gone');
  });

  it('refuses texts that are too long, and shows every mistake at once', () => {
    expect(check({ paidTo: 'x'.repeat(121), note: 'y'.repeat(301), amount: '', category: '', spentOn: '' }).errors).toEqual({
      amount: 'errors.required',
      category: 'expenses.errors.category',
      spentOn: 'errors.required',
      paidTo: 'errors.tooLong',
      note: 'errors.tooLong',
    });
    expect(check({ paidTo: 'x'.repeat(120), note: 'y'.repeat(300) }).errors).toBeUndefined();
  });

  it('makes a proper id, also in a browser without randomUUID', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newId()).toMatch(uuid);
    vi.stubGlobal('crypto', { getRandomValues: (a) => a.map((_, i) => (i * 37 + 250) & 0xff) });
    expect(newId()).toMatch(uuid);
    vi.unstubAllGlobals();
    expect(new Set(Array.from({ length: 200 }, newId)).size).toBe(200);
  });

  it('goes to the database and back without changing', () => {
    const { expense } = check({ category: 'marketing', source: 'google', paidTo: 'Google', note: 'Ads', amount: '1250.75', spentOn: '2026-11-20' });
    const row = expenseToRow(expense, KWD);
    expect(row).toEqual({ spent_on: '2026-11-20', amount: '1250.750', category: 'marketing', lead_source: 'google', paid_to: 'Google', note: 'Ads' });
    const [saved] = buildExpenses([{ id: 'x', ...row, amount: 1250.75, created_at: '', updated_at: '' }], KWD);
    expect(saved).toMatchObject(expense);
    expect(validateExpense(expenseToForm(saved, KWD), { currency: KWD, today }).expense).toEqual(expense);
    expect(expenseToRow(check().expense, KWD)).toMatchObject({ lead_source: null, paid_to: null, note: null });
  });
});
