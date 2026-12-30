import { describe, it, expect } from 'vitest';
import {
  badMonth,
  buildPeople,
  changedMonths,
  draftPerson,
  emptyTermsForm,
  firstMonthFor,
  firstMonthOf,
  itemToRow,
  lastMonthFor,
  lostItems,
  matchesPerson,
  nextPayDay,
  payDates,
  payrollMonth,
  paysAfterMonth,
  personMonth,
  personMonths,
  salaryOf,
  sameTerms,
  shareOf,
  sinceError,
  stateIn,
  stopOf,
  termsIn,
  termsToForm,
  termsToRow,
  upcoming,
  usualPayDay,
  validateChange,
  validateItem,
  validatePerson,
  validateStop,
  validateTerms,
  withItem,
  withStop,
  withTerms,
  withoutItem,
  withoutTerms,
  workedShare,
} from './payroll.js';
import { addMonths, monthOf, monthSpan } from './months.js';
import { addDays } from './time.js';

const KWD = 'KWD';
const terms = (basic, extra = {}) => ({ basic, housing: 0, transport: 0, other: 0, payDay: 25, timing: 'same', ...extra });
const person = (id, since, t, startDay = 1) => ({ ...draftPerson({ since, terms: t, firstMonth: firstMonthFor(since, t, startDay) }), id });
const item = (id, month, kind, amount, extra = {}) => ({ id, month, kind, amount, givenOn: null, note: '', createdAt: id, ...extra });
// The example agreed with the owner: Ahmed, KWD 300, paid on the 25th, since 1 September 2026.
const ahmed = () => person('ahmed', '2026-09-01', terms(300000));

describe('the agreed example', () => {
  it('takes 300 off September, October and November, and off December on the 25th', () => {
    const before = { startDay: 1, today: '2026-12-22' };
    expect(personMonths(ahmed(), '2026-12', before).map((l) => [l.month, l.cost, l.counted, l.off])).toEqual([
      ['2026-12', 300000, false, '2026-12-25'],
      ['2026-11', 300000, true, '2026-11-25'],
      ['2026-10', 300000, true, '2026-10-25'],
      ['2026-09', 300000, true, '2026-09-25'],
    ]);
    expect(payrollMonth([ahmed()], '2026-12', before)).toMatchObject({ cost: 300000, counted: 0, coming: 300000, left: 300000, leftCount: 1, nextOff: '2026-12-25' });
    // On the pay day itself it comes off, and nothing is left to pay.
    expect(payrollMonth([ahmed()], '2026-12', { startDay: 1, today: '2026-12-24' })).toMatchObject({ counted: 0, coming: 300000 });
    expect(payrollMonth([ahmed()], '2026-12', { startDay: 1, today: '2026-12-25' })).toMatchObject({ counted: 300000, coming: 0, left: 0, leftCount: 0, nextOff: null });
    // Nothing before September.
    expect(personMonth(ahmed(), '2026-08', before)).toBeNull();
    expect(payrollMonth([ahmed()], '2026-08', before)).toMatchObject({ cost: 0, counted: 0, left: 0, lines: [] });
  });

  it('shows which past months lose money before the person is saved', () => {
    expect(changedMonths(null, ahmed(), { startDay: 1, today: '2026-12-22' })).toEqual([
      { month: '2026-09', from: 0, to: 300000 },
      { month: '2026-10', from: 0, to: 300000 },
      { month: '2026-11', from: 0, to: 300000 },
    ]);
    // Starting this month changes nothing yet.
    expect(changedMonths(null, person('x', '2026-12-01', terms(300000)), { startDay: 1, today: '2026-12-22' })).toEqual([]);
  });
});

describe('pay days', () => {
  it('uses the last day when the month is too short', () => {
    const t = terms(1, { payDay: 31 });
    expect(payDates('2026-02', t).off).toBe('2026-02-28');
    expect(payDates('2028-02', t).off).toBe('2028-02-29');
    expect(payDates('2026-04', t).off).toBe('2026-04-30');
    expect(payDates('2026-12', t).off).toBe('2026-12-31');
    expect(payDates('2026-02', terms(1, { payDay: 30 })).off).toBe('2026-02-28');
  });

  it('paid the next month: comes off the month that was worked, on its last day', () => {
    const t = terms(1, { payDay: 5, timing: 'next' });
    expect(payDates('2026-11', t)).toEqual({ first: '2026-11-01', last: '2026-11-30', off: '2026-11-30', payOn: '2026-12-05' });
    expect(payDates('2026-12', t)).toMatchObject({ off: '2026-12-31', payOn: '2027-01-05' });
    expect(payDates('2027-01', terms(1, { payDay: 31, timing: 'next' }))).toMatchObject({ off: '2027-01-31', payOn: '2027-02-28' });
  });

  it('follows a month that starts on the 26th', () => {
    expect(payDates('2026-12', terms(1, { payDay: 25 }), 26)).toEqual({ first: '2026-11-26', last: '2026-12-25', off: '2026-12-25', payOn: '2026-12-25' });
    expect(payDates('2026-12', terms(1, { payDay: 1 }), 26)).toMatchObject({ off: '2026-12-01', payOn: '2026-12-01' });
    // Paid on the 28th, after the month closed on the 25th: comes off on the last day either way.
    expect(payDates('2026-12', terms(1, { payDay: 28 }), 26)).toMatchObject({ off: '2026-12-25', payOn: '2026-12-28' });
    expect(payDates('2026-12', terms(1, { payDay: 28, timing: 'next' }), 26)).toMatchObject({ off: '2026-12-25', payOn: '2026-12-28' });
    expect(payDates('2026-12', terms(1, { payDay: 1, timing: 'next' }), 26)).toMatchObject({ off: '2026-12-25', payOn: '2027-01-01' });
    expect(paysAfterMonth(28, 26)).toBe(true);
    expect(paysAfterMonth(25, 26)).toBe(false);
    expect(paysAfterMonth(28, 1)).toBe(false);
  });

  it('for every month start (1 to 28), pay day (1 to 31) and timing: one salary a month, inside its own month', () => {
    for (let start = 1; start <= 28; start += 1) {
      for (let payDay = 1; payDay <= 31; payDay += 1) {
        for (const timing of ['same', 'next']) {
          let previous = null;
          for (let m = '2027-01'; m <= '2028-04'; m = addMonths(m, 1)) {
            const d = payDates(m, { payDay, timing }, start);
            const at = `${m} start ${start} pay ${payDay} ${timing}`;
            const span = monthSpan(m, start);
            if (d.off < span.first || d.off > span.last) throw new Error(`comes off outside its month: ${at}`);
            if (monthOf(d.off, start) !== m) throw new Error(`comes off another month: ${at}`);
            if (d.payOn < d.off) throw new Error(`paid before it comes off: ${at}`);
            if (timing === 'next' && (d.off !== span.last || d.payOn <= span.last)) throw new Error(`next month: ${at}`);
            if (timing === 'same' && (d.payOn > span.last) !== paysAfterMonth(payDay, start)) throw new Error(`after the month: ${at}`);
            if (timing === 'same' && !paysAfterMonth(payDay, start) && d.off !== d.payOn) throw new Error(`not on the pay day: ${at}`);
            // Pay days are about a month apart: none skipped, none twice.
            if (previous) {
              const gap = (Date.parse(d.payOn) - Date.parse(previous)) / 86400000;
              if (gap < 28 || gap > 31) throw new Error(`${gap} days between pay days: ${at}`);
            }
            previous = d.payOn;
          }
        }
      }
    }
    expect(true).toBe(true);
  });

  it('the first salary is the first one that comes off on or after "payroll since"', () => {
    expect(firstMonthFor('2026-09-01', terms(1))).toBe('2026-09');
    expect(firstMonthFor('2026-09-25', terms(1))).toBe('2026-09');
    expect(firstMonthFor('2026-09-26', terms(1))).toBe('2026-10'); // joined after the pay day
    expect(firstMonthFor('2026-09-26', terms(1, { timing: 'next', payDay: 5 }))).toBe('2026-09');
    expect(firstMonthFor('2026-11-28', terms(1), 26)).toBe('2026-12'); // 26 Nov to 25 Dec
    for (const start of [1, 2, 5, 15, 16, 20, 26, 28]) {
      for (const payDay of [1, 5, 15, 25, 28, 31]) {
        for (const timing of ['same', 'next']) {
          const t = { payDay, timing };
          for (let day = '2027-12-20'; day <= '2028-03-20'; day = addDays(day, 1)) {
            const m = firstMonthFor(day, t, start);
            if (payDates(m, t, start).off < day || payDates(addMonths(m, -1), t, start).off >= day) throw new Error(`${day} ${start} ${payDay} ${timing}`);
          }
        }
      }
    }
  });

  it('finds the next pay day, also for a salary earned last month', () => {
    const ctx = { startDay: 1, today: '2026-12-03' };
    const next5 = person('b', '2026-09-01', terms(200000, { payDay: 5, timing: 'next' }));
    expect(nextPayDay([ahmed(), next5], ctx)).toEqual({ date: '2026-12-05', amount: 200000, count: 1 });
    expect(nextPayDay([ahmed(), person('c', '2026-01-01', terms(100000))], { startDay: 1, today: '2026-12-22' })).toEqual({ date: '2026-12-25', amount: 400000, count: 2 });
    expect(nextPayDay([ahmed()], { startDay: 1, today: '2026-12-25' })).toEqual({ date: '2026-12-25', amount: 300000, count: 1 });
    expect(nextPayDay([ahmed()], { startDay: 1, today: '2026-12-26' })).toEqual({ date: '2027-01-25', amount: 300000, count: 1 });
    expect(nextPayDay([], ctx)).toBeNull();
    // Fully paid early: nothing to hand over that day.
    const early = withItem(ahmed(), item('a', '2026-12', 'advance', 300000));
    expect(nextPayDay([early], { startDay: 1, today: '2026-12-22' }).date).toBe('2027-01-25');
    // The same answer as looking a whole year around.
    for (const start of [1, 10, 26]) {
      for (const payDay of [1, 9, 25, 31]) {
        for (const timing of ['same', 'next']) {
          const p = person('p', '2026-01-01', terms(1000, { payDay, timing }), start);
          for (let today = '2026-12-20'; today <= '2027-03-05'; today = addDays(today, 1)) {
            let best = null;
            for (let m = '2026-09'; m <= '2027-09'; m = addMonths(m, 1)) {
              const { payOn } = payDates(m, terms(1000, { payDay, timing }), start);
              if (payOn >= today && (!best || payOn < best)) best = payOn;
            }
            if (nextPayDay([p], { startDay: start, today }).date !== best) throw new Error(`${today} ${start} ${payDay} ${timing}`);
          }
        }
      }
    }
  });
});

describe('one month', () => {
  const ctx = { startDay: 1, today: '2026-12-26' };

  it('adds allowances, bonus and overtime, and takes deductions off', () => {
    let p = person('p', '2026-09-01', terms(300000, { housing: 50000, transport: 20000, other: 5000 }));
    expect(salaryOf(p.terms[0])).toBe(375000);
    p = withItem(p, item('1', '2026-12', 'bonus', 25000));
    p = withItem(p, item('2', '2026-12', 'overtime', 10500));
    p = withItem(p, item('3', '2026-12', 'overtime', 4500));
    p = withItem(p, item('4', '2026-12', 'deduction', 40000));
    expect(personMonth(p, '2026-12', ctx)).toMatchObject({ normal: 375000, salary: 375000, bonus: 25000, overtime: 15000, deduction: 40000, cost: 375000, left: 375000, counted: true, paid: true });
    // Only that month.
    expect(personMonth(p, '2026-11', ctx)).toMatchObject({ cost: 375000, bonus: 0, overtime: 0, deduction: 0 });
  });

  it('an advance never adds to the cost, it only lowers what is left to pay', () => {
    const p = withItem(ahmed(), item('1', '2026-12', 'advance', 100000));
    const before = { startDay: 1, today: '2026-12-22' };
    expect(personMonth(p, '2026-12', before)).toMatchObject({ cost: 300000, advance: 100000, left: 200000 });
    expect(payrollMonth([p], '2026-12', before)).toMatchObject({ cost: 300000, coming: 300000, left: 200000, advance: 100000 });
    expect(payrollMonth([p], '2026-12', ctx)).toMatchObject({ counted: 300000, left: 0 });
  });

  it('a changed salary counts for that month only', () => {
    const p = withItem(ahmed(), item('1', '2026-09', 'salary', 210000));
    expect(personMonth(p, '2026-09', ctx)).toMatchObject({ normal: 300000, salary: 210000, changed: true, cost: 210000 });
    expect(personMonth(p, '2026-10', ctx)).toMatchObject({ salary: 300000, changed: false, cost: 300000 });
    // A second one replaces the first.
    const again = withItem(p, item('2', '2026-09', 'salary', 0));
    expect(again.items).toHaveLength(1);
    expect(personMonth(again, '2026-09', ctx).cost).toBe(0);
  });

  it('suggests a part salary for the days worked', () => {
    expect(workedShare('2026-09', 1, { from: '2026-09-10' })).toEqual({ worked: 21, days: 30 });
    expect(shareOf(300000, { worked: 21, days: 30 })).toBe(210000);
    expect(shareOf(10000, { worked: 1, days: 3 })).toBe(3333);
    expect(workedShare('2026-09', 1, { from: '2026-09-01' })).toBeNull();
    expect(workedShare('2026-10', 1, { from: '2026-09-26' })).toBeNull();
    expect(workedShare('2026-12', 1, { to: '2026-12-10' })).toEqual({ worked: 10, days: 31 });
    expect(workedShare('2026-12', 1, { to: '2026-12-31' })).toBeNull();
    expect(workedShare('2026-12', 1, { from: '2026-12-05', to: '2026-12-10' })).toEqual({ worked: 6, days: 31 });
    expect(workedShare('2026-12', 26, { from: '2026-12-16' })).toEqual({ worked: 10, days: 30 });
  });
});

describe('raises, stopping and coming back', () => {
  const ctx = { startDay: 1, today: '2026-12-26' };
  const costs = (p, from, to) => {
    const out = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) out.push(personMonth(p, m, ctx)?.cost ?? null);
    return out;
  };

  it('a raise starts from its month, older months keep the old salary', () => {
    const p = withTerms(ahmed(), { fromMonth: '2026-11', terms: terms(350000) });
    expect(costs(p, '2026-08', '2027-01')).toEqual([null, 300000, 300000, 350000, 350000, 350000]);
    expect(changedMonths(ahmed(), p, ctx)).toEqual([
      { month: '2026-11', from: 300000, to: 350000 },
      { month: '2026-12', from: 300000, to: 350000 },
    ]);
    // The same month again replaces it.
    const again = withTerms(p, { fromMonth: '2026-11', terms: terms(340000) });
    expect(again.terms).toHaveLength(2);
    expect(costs(again, '2026-10', '2026-12')).toEqual([300000, 340000, 340000]);
    // Taken away: the first salary carries on. The first one can't be taken away.
    expect(costs(withoutTerms(again, '2026-11'), '2026-10', '2026-12')).toEqual([300000, 300000, 300000]);
    expect(withoutTerms(again, '2026-09').terms).toHaveLength(2);
  });

  it('moves the first month when "payroll since" changes, but never for an amount', () => {
    const earlier = withTerms(ahmed(), { fromMonth: '2026-09', terms: terms(300000), since: '2026-07-01' });
    expect(earlier.since).toBe('2026-07-01');
    expect(changedMonths(ahmed(), earlier, ctx).map((c) => c.month)).toEqual(['2026-07', '2026-08']);
    const part = withItem(ahmed(), item('1', '2026-09', 'salary', 100000));
    const later = withTerms(part, { fromMonth: '2026-09', terms: terms(300000), since: '2026-11-01' });
    expect(firstMonthOf(later)).toBe('2026-11');
    expect(later.items).toEqual([]); // September has no salary any more
    expect(lostItems(part, later).map((i) => i.id)).toEqual(['1']);
    // The company changed its month start since: amounts alone still leave the first month alone.
    const p = person('p', '2026-09-28', terms(300000, { payDay: 28 }));
    expect(firstMonthOf(p)).toBe('2026-09');
    expect(firstMonthOf(withTerms(p, { fromMonth: '2026-09', terms: terms(1, { payDay: 28 }) }, 26))).toBe('2026-09');
  });

  it('stop from now: past months stay the same, nothing after', () => {
    const p = withStop(ahmed(), { lastDay: '2026-11-30', lastMonth: '2026-11' });
    expect(costs(p, '2026-09', '2027-01')).toEqual([300000, 300000, 300000, null, null]);
    expect(changedMonths(ahmed(), p, { startDay: 1, today: '2026-12-22' })).toEqual([]);
    expect(changedMonths(ahmed(), p, ctx)).toEqual([{ month: '2026-12', from: 300000, to: 0 }]);
    expect(stopOf(p)).toEqual({ lastMonth: '2026-11', lastDay: '2026-11-30' });
    expect(stopOf(ahmed())).toBeNull();
    expect([stateIn(p, '2026-08'), stateIn(p, '2026-11'), stateIn(p, '2026-12')]).toEqual(['later', 'on', 'stopped']);
  });

  it('a different last salary, records after it removed, and a corrected last day', () => {
    let p = withItem(ahmed(), item('b', '2027-01', 'bonus', 1000));
    p = withTerms(p, { fromMonth: '2027-02', terms: terms(400000) });
    const stopped = withStop(p, { lastDay: '2026-12-10', lastMonth: '2026-12', amount: 96774 });
    expect(costs(stopped, '2026-11', '2027-03')).toEqual([300000, 96774, null, null, null]);
    expect(lostItems(p, stopped).map((i) => i.id)).toEqual(['b']);
    const fixed = withStop(stopped, { lastDay: '2027-01-31', lastMonth: '2027-01' });
    expect(costs(fixed, '2026-11', '2027-03')).toEqual([300000, 96774, 300000, null, null]);
    const full = withStop(stopped, { lastDay: '2026-12-31', lastMonth: '2026-12' });
    expect(costs(full, '2026-11', '2027-01')).toEqual([300000, 300000, null]);
  });

  it('someone who comes back has a gap in between', () => {
    const p = withStop(ahmed(), { lastDay: '2026-10-31', lastMonth: '2026-10' });
    const back = withTerms(p, { fromMonth: '2026-12', terms: terms(320000) });
    expect(costs(back, '2026-09', '2027-01')).toEqual([300000, 300000, null, 320000, 320000]);
    expect(stateIn(back, '2026-11')).toBe('stopped');
    expect(personMonths(back, '2026-12', ctx).map((l) => l.month)).toEqual(['2026-12', '2026-10', '2026-09']);
    // Without the return, its records have no month to belong to.
    const bonus = withItem(back, item('b', '2027-02', 'bonus', 5000));
    expect(withoutTerms(bonus, '2026-12').items).toEqual([]);
    expect(lostItems(bonus, withoutTerms(bonus, '2026-12')).map((i) => i.id)).toEqual(['b']);
    expect(withoutTerms(bonus, '2026-11').items).toHaveLength(1);
    // Undoing the stop fills the gap with the old salary.
    expect(costs(withoutTerms(back, '2026-11'), '2026-09', '2026-12')).toEqual([300000, 300000, 300000, 320000]);
  });

  it('sees when a new salary is the same as the old one', () => {
    const a = terms(300000);
    expect(sameTerms(a, { ...a })).toBe(true);
    expect(sameTerms(a, { ...a, fromMonth: '2026-12', stopped: false })).toBe(true);
    for (const key of ['basic', 'housing', 'transport', 'other', 'payDay']) expect(sameTerms(a, { ...a, [key]: a[key] + 1 })).toBe(false);
    expect(sameTerms(a, { ...a, timing: a.timing === 'same' ? 'next' : 'same' })).toBe(false);
  });

  it('knows which salary comes off next', () => {
    const at = (today) => ({ startDay: 1, today });
    expect(upcoming(ahmed(), at('2026-12-22'))).toMatchObject({ month: '2026-12', off: '2026-12-25' });
    expect(upcoming(ahmed(), at('2026-12-25'))).toMatchObject({ month: '2027-01', off: '2027-01-25' });
    expect(upcoming(person('x', '2027-06-01', terms(1)), at('2026-12-22'))).toMatchObject({ month: '2027-06' });
    const stopped = withStop(ahmed(), { lastDay: '2026-11-30', lastMonth: '2026-11' });
    expect(upcoming(stopped, at('2026-12-22'))).toBeNull();
    expect(upcoming(withTerms(stopped, { fromMonth: '2027-05', terms: terms(1000) }), at('2026-12-22'))).toMatchObject({ month: '2027-05', cost: 1000 });
  });

  it('delete all records: every counted month gets its money back', () => {
    const p = withTerms(ahmed(), { fromMonth: '2026-11', terms: terms(350000) });
    expect(changedMonths(p, null, { startDay: 1, today: '2026-12-22' })).toEqual([
      { month: '2026-09', from: 300000, to: 0 },
      { month: '2026-10', from: 300000, to: 0 },
      { month: '2026-11', from: 350000, to: 0 },
    ]);
  });

  it('changing the month start never loses or doubles a salary', () => {
    // Each month name has one salary, whatever day the month starts on.
    const p = withItem(withTerms(ahmed(), { fromMonth: '2026-11', terms: terms(350000) }), item('1', '2026-10', 'bonus', 5000));
    for (let start = 1; start <= 28; start += 1) {
      const c = { startDay: start, today: '2027-03-31' };
      const total = personMonths(p, '2027-01', c).reduce((sum, l) => sum + l.cost, 0);
      expect(total, `start ${start}`).toBe(300000 * 2 + 5000 + 350000 * 3);
      expect(personMonths(p, '2027-01', c).every((l) => l.counted)).toBe(true);
    }
  });
});

describe('adding a person', () => {
  const staff = [
    { id: 's1', name: 'Ahmed Ali', phone: '+96550001234', color: 'blue', active: true, position: 1 },
    { id: 's2', name: 'Ravi Kumar', phone: null, color: 'teal', active: true, position: 2 },
  ];
  const ctx = { currency: KWD, staff, onPayroll: new Set(['s2']), today: '2026-12-22', startDay: 1 };
  const form = (extra = {}) => ({
    isNew: false,
    staffId: 's1',
    name: '',
    phone: '',
    phoneCountry: 'KW',
    color: 'blue',
    jobTitle: '',
    isTechnician: false,
    since: '2026-09-01',
    ...emptyTermsForm({ basic: '300', payDay: '25' }),
    firstChoice: '',
    firstAmount: '',
    ...extra,
  });

  it('accepts someone from the team', () => {
    expect(validatePerson(form({ jobTitle: ' Senior  technician ', housing: '50.5' }), ctx)).toEqual({
      staffId: 's1',
      person: { job_title: 'Senior technician' },
      since: '2026-09-01',
      terms: terms(300000, { housing: 50500 }),
      firstMonth: '2026-09',
      firstAmount: null,
    });
  });

  it('never adds the same person twice', () => {
    expect(validatePerson(form({ staffId: 's2' }), ctx).errors.staffId).toBe('errors.payrollExists');
    expect(validatePerson(form({ staffId: '' }), ctx).errors.staffId).toBe('payroll.errors.choosePerson');
    const same = validatePerson(form({ isNew: true, staffId: '', name: ' ahmed   ALI' }), ctx); // extra spaces do not make it a new person
    expect(same.errors.name).toBe('payroll.errors.inTeam');
    expect(same.sameName.id).toBe('s1');
    expect(validatePerson(form({ isNew: true, name: 'RAVI kumar' }), ctx).errors.name).toBe('errors.payrollExists');
  });

  it('accepts a new person who is not a technician', () => {
    const ok = validatePerson(form({ isNew: true, staffId: '', name: ' Sara  Omar ', phone: '5000 9999', jobTitle: 'Accountant' }), ctx);
    expect(ok.staffId).toBeNull();
    expect(ok.person).toMatchObject({ name: 'Sara Omar', phone: '+96550009999', job_title: 'Accountant', is_technician: false });
    expect(validatePerson(form({ isNew: true, name: 'Omar', phone: '12' }), ctx).errors.phone).toBe('errors.invalidPhone');
    expect(validatePerson(form({ isNew: true, name: '' }), ctx).errors.name).toBe('errors.required');
  });

  it('checks the day, the amounts and the pay day', () => {
    const e = validatePerson(form({ since: '', basic: '', housing: 'abc', transport: '1.2345', payDay: '', jobTitle: 'x'.repeat(61) }), ctx).errors;
    expect(e).toEqual({
      since: 'errors.required',
      basic: 'errors.required',
      housing: 'errors.invalidAmount',
      transport: 'errors.invalidAmount',
      payDay: 'errors.required',
      jobTitle: 'errors.tooLong',
    });
    expect(validatePerson(form({ payDay: '32' }), ctx).errors.payDay).toBe('payroll.errors.payDay');
    expect(validatePerson(form({ basic: '-5' }), ctx).errors.basic).toBe('errors.invalidAmount');
    expect(validatePerson(form({ basic: '٣٠٠٫٥' }), ctx).terms.basic).toBe(300500);
    expect(validatePerson(form({ basic: '0' }), ctx).terms.basic).toBe(0); // paid by commission only
    expect(sinceError('1999-12-31', '2026-12-22')).toBe('payroll.errors.since');
    expect(sinceError('2028-01-01', '2026-12-22')).toBe('payroll.errors.since');
    expect(sinceError('2026-02-30', '2026-12-22')).toBe('errors.invalidDate');
    expect(sinceError('2027-06-01', '2026-12-22')).toBeNull();
  });

  it('asks how much the first month is when only part of it was worked', () => {
    const joined = { since: '2026-09-10' };
    expect(validatePerson(form(joined), ctx).errors).toEqual({ firstChoice: 'payroll.errors.choose' });
    expect(validatePerson(form({ ...joined, firstChoice: 'full' }), ctx)).toMatchObject({ firstMonth: '2026-09', firstAmount: null });
    expect(validatePerson(form({ ...joined, firstChoice: 'part' }), ctx).firstAmount).toBe(210000);
    expect(validatePerson(form({ ...joined, firstChoice: 'other', firstAmount: '150' }), ctx).firstAmount).toBe(150000);
    expect(validatePerson(form({ ...joined, firstChoice: 'other', firstAmount: '300' }), ctx).firstAmount).toBeNull();
    expect(validatePerson(form({ ...joined, firstChoice: 'other', firstAmount: '' }), ctx).errors).toEqual({ firstAmount: 'errors.required' });
    // Joined after the pay day: the first salary is October's, a whole month.
    expect(validatePerson(form({ since: '2026-09-27' }), ctx)).toMatchObject({ firstMonth: '2026-10', firstAmount: null });
  });

  it('fills in the pay day most people already have', () => {
    expect(usualPayDay([])).toBe('');
    expect(usualPayDay([person('a', '2026-01-01', terms(1, { payDay: 28 })), person('b', '2026-01-01', terms(1)), person('c', '2026-01-01', terms(1))])).toBe('25');
    expect(usualPayDay([person('a', '2026-01-01', terms(1, { payDay: 28 })), person('b', '2026-01-01', terms(1, { payDay: 5 }))])).toBe('5');
  });
});

describe('changing a salary', () => {
  const ctx = { currency: KWD, startDay: 1, today: '2026-12-22' };
  const form = (p, extra) => ({ ...termsToForm(p.terms[0], KWD), since: p.since, ...extra });

  it('accepts a raise from any month up to a year ahead', () => {
    const p = ahmed();
    const ok = validateChange(form(p, { fromMonth: '2027-01', basic: '350' }), p, ctx);
    expect(ok).toMatchObject({ fromMonth: '2027-01', since: null });
    expect(ok.after.terms.map((t) => [t.fromMonth, t.basic])).toEqual([['2026-09', 300000], ['2027-01', 350000]]);
    expect(validateChange(form(p, { fromMonth: '2026-08' }), p, ctx).errors.fromMonth).toBe('errors.required');
    expect(validateChange(form(p, { fromMonth: '2028-01' }), p, ctx).errors.fromMonth).toBe('errors.required');
    expect(validateChange(form(p, { fromMonth: '2027-01', basic: '' }), p, ctx).errors.basic).toBe('errors.required');
  });

  it('can correct "payroll since" with the first salary', () => {
    const p = withTerms(ahmed(), { fromMonth: '2026-11', terms: terms(350000) });
    const ok = validateChange(form(p, { fromMonth: '2026-09', since: '2026-08-01' }), p, ctx);
    expect(ok.since).toBe('2026-08-01');
    expect(firstMonthOf(ok.after)).toBe('2026-08');
    expect(validateChange(form(p, { fromMonth: '2026-09', since: '2026-11-01' }), p, ctx)).toEqual({ errors: { since: 'payroll.errors.startAfterChange' }, month: '2026-11' });
    expect(validateChange(form(p, { fromMonth: '2026-09', since: '1990-01-01' }), p, ctx).errors.since).toBe('payroll.errors.since');
    // The same day is no change of day at all.
    expect(validateChange(form(p, { fromMonth: '2026-09', basic: '310' }), p, ctx).since).toBeNull();
  });

  it('refuses a salary lower than what was already taken early', () => {
    const p = withItem(ahmed(), item('1', '2026-12', 'advance', 200000));
    expect(validateChange(form(p, { fromMonth: '2026-12', basic: '150' }), p, ctx)).toEqual({ errors: { basic: 'payroll.errors.belowTaken' }, month: '2026-12', need: 200000 });
    expect(validateChange(form(p, { fromMonth: '2026-12', basic: '200' }), p, ctx).errors).toBeUndefined();
  });

  it('keeps the form and the database in step', () => {
    const t = terms(300000, { housing: 50500 });
    expect(termsToForm(t, KWD)).toEqual({ basic: '300.000', housing: '50.500', transport: '', other: '', payDay: '25', timing: 'same' });
    expect(termsToRow(t, KWD)).toEqual({ basic: '300.000', housing: '50.500', transport: '0.000', other_allowance: '0.000', pay_day: 25, timing: 'same' });
    expect(validateTerms(termsToForm(t, KWD), KWD).terms).toEqual(t);
    expect(validateTerms({ ...termsToForm(t, 'SAR'), basic: '10.005' }, 'SAR').errors.basic).toBe('errors.invalidAmount');
  });
});

describe('one-month records', () => {
  const ctx = { currency: KWD, today: '2026-12-22' };
  const form = (extra) => ({ kind: 'bonus', month: '2026-12', amount: '10', givenOn: '', note: '', ...extra });

  it('accepts each kind', () => {
    const p = ahmed();
    expect(validateItem(form({ note: ' Good work ' }), p, ctx).item).toMatchObject({ kind: 'bonus', month: '2026-12', amount: 10000, note: 'Good work', givenOn: null });
    expect(validateItem(form({ kind: 'advance', amount: '100', givenOn: '2026-12-10' }), p, ctx).item.givenOn).toBe('2026-12-10');
    expect(validateItem(form({ kind: 'bonus', givenOn: '2026-12-10' }), p, ctx).item.givenOn).toBeNull();
    expect(validateItem(form({ kind: 'salary', amount: '0' }), p, ctx).item.amount).toBe(0);
    expect(itemToRow(validateItem(form({ kind: 'advance', amount: '100' }), p, ctx).item, KWD)).toEqual({ kind: 'advance', month: '2026-12-01', amount: '100.000', given_on: null, note: null });
  });

  it('refuses wrong amounts, months and dates', () => {
    const p = ahmed();
    expect(validateItem(form({ amount: '' }), p, ctx).errors.amount).toBe('errors.required');
    expect(validateItem(form({ amount: '0' }), p, ctx).errors.amount).toBe('errors.invalidAmount');
    expect(validateItem(form({ amount: '1.2345' }), p, ctx).errors.amount).toBe('errors.invalidAmount');
    expect(validateItem(form({ month: '2026-08' }), p, ctx).errors.month).toBe('payroll.errors.noSalaryMonth');
    expect(validateItem(form({ month: '' }), p, ctx).errors.month).toBe('payroll.errors.noSalaryMonth');
    expect(validateItem(form({ kind: 'gift' }), p, ctx).errors.kind).toBe('errors.required');
    expect(validateItem(form({ kind: 'advance', givenOn: '2026-12-23' }), p, ctx).errors.givenOn).toBe('errors.invalidDate');
    expect(validateItem(form({ note: 'x'.repeat(301) }), p, ctx).errors.note).toBe('errors.tooLong');
  });

  it('never takes more than the month has, and says how much would fit', () => {
    let p = withItem(ahmed(), item('1', '2026-12', 'advance', 100000));
    expect(validateItem(form({ kind: 'deduction', amount: '200.001' }), p, ctx)).toEqual({ errors: { amount: 'payroll.errors.deductionTooBig' }, limit: 200000, month: '2026-12' });
    expect(validateItem(form({ kind: 'deduction', amount: '200' }), p, ctx).errors).toBeUndefined();
    p = withItem(p, item('2', '2026-12', 'deduction', 50000));
    expect(validateItem(form({ kind: 'advance', amount: '151' }), p, ctx)).toEqual({ errors: { amount: 'payroll.errors.advanceTooBig' }, limit: 150000, month: '2026-12' });
    // Changing one: its own old amount does not count against it.
    expect(validateItem(form({ amount: '250' }), p, ctx, p.items[0]).after.items.find((i) => i.id === '1').amount).toBe(250000);
    expect(validateItem(form({ amount: '251' }), p, ctx, p.items[0]).limit).toBe(250000);
    // A lower salary or bonus has to cover what is already taken.
    expect(validateItem(form({ kind: 'salary', amount: '149' }), p, ctx)).toEqual({ errors: { amount: 'payroll.errors.belowTaken' }, need: 150000, month: '2026-12' });
    const b = withItem(withItem(ahmed(), item('1', '2026-12', 'bonus', 50000)), item('2', '2026-12', 'advance', 340000));
    expect(validateItem(form({ amount: '30' }), b, ctx, b.items[0])).toEqual({ errors: { amount: 'payroll.errors.belowTaken' }, need: 40000, month: '2026-12' });
    expect(badMonth(withoutItem(b, '1'))).toEqual({ month: '2026-12', need: 340000 });
    expect(badMonth(b)).toBeNull();
  });
});

describe('stopping a salary', () => {
  const ctx = { currency: KWD, startDay: 1, today: '2026-12-22' };
  const form = (extra) => ({ lastDay: '2026-12-10', lastChoice: '', lastAmount: '', ...extra });

  it('finds the last month from the last working day', () => {
    expect(lastMonthFor('2026-12-10', ahmed(), ctx)).toEqual({ lastMonth: '2026-12', normal: 300000, share: { worked: 10, days: 31 } });
    expect(lastMonthFor('2026-11-30', ahmed(), ctx)).toEqual({ lastMonth: '2026-11', normal: 300000, share: null });
    expect(lastMonthFor('2026-08-31', ahmed(), ctx)).toEqual({ error: 'payroll.errors.lastDayBeforeStart' });
    expect(lastMonthFor('2028-08-31', ahmed(), ctx)).toEqual({ error: 'payroll.errors.lastDayTooFar' });
    expect(lastMonthFor('', ahmed(), ctx)).toEqual({ error: 'errors.required' });
    // Joined on 27 September, after the pay day, and left on the 30th: paid with October's salary.
    expect(lastMonthFor('2026-09-30', person('x', '2026-09-27', terms(300000)), ctx)).toEqual({ lastMonth: '2026-10', normal: 300000, share: null });
    // Joined and left in the same month.
    expect(lastMonthFor('2026-12-10', person('x', '2026-12-05', terms(300000)), ctx).share).toEqual({ worked: 6, days: 31 });
    // Not on payroll in between two jobs.
    const gap = withTerms(withStop(ahmed(), { lastDay: '2026-09-30', lastMonth: '2026-09' }), { fromMonth: '2026-12', terms: terms(1000) });
    expect(lastMonthFor('2026-11-05', gap, ctx)).toEqual({ error: 'payroll.errors.lastDayNoSalary' });
  });

  it('asks how much the last salary is', () => {
    expect(validateStop(form(), ahmed(), ctx).errors).toEqual({ lastChoice: 'payroll.errors.choose' });
    expect(validateStop(form({ lastChoice: 'full' }), ahmed(), ctx)).toMatchObject({ lastDay: '2026-12-10', lastMonth: '2026-12', amount: null });
    expect(validateStop(form({ lastChoice: 'part' }), ahmed(), ctx).amount).toBe(96774);
    expect(validateStop(form({ lastChoice: 'other', lastAmount: '0' }), ahmed(), ctx).amount).toBe(0);
    expect(validateStop(form({ lastChoice: 'other', lastAmount: 'x' }), ahmed(), ctx).errors).toEqual({ lastAmount: 'errors.invalidAmount' });
    expect(validateStop(form({ lastDay: '' }), ahmed(), ctx).errors).toEqual({ lastDay: 'errors.required' });
  });

  it('the last salary has to cover an advance already taken', () => {
    const p = withItem(ahmed(), item('1', '2026-12', 'advance', 150000));
    expect(validateStop(form({ lastChoice: 'part' }), p, ctx)).toEqual({ errors: { lastChoice: 'payroll.errors.belowTaken' }, month: '2026-12', need: 150000 });
    expect(validateStop(form({ lastChoice: 'other', lastAmount: '149' }), p, ctx).errors).toEqual({ lastAmount: 'payroll.errors.belowTaken' });
    expect(validateStop(form({ lastChoice: 'other', lastAmount: '150' }), p, ctx).amount).toBe(150000);
  });

  it('can correct the last day afterwards', () => {
    const p = validateStop(form({ lastChoice: 'part' }), ahmed(), ctx).after;
    const fixed = validateStop(form({ lastDay: '2026-12-31', lastChoice: 'full' }), p, ctx).after;
    expect(personMonth(fixed, '2026-12', ctx).cost).toBe(300000);
    expect(stopOf(fixed)).toEqual({ lastMonth: '2026-12', lastDay: '2026-12-31' });
    expect(fixed.terms.filter((t) => t.stopped)).toHaveLength(1);
  });
});

describe('reading the database', () => {
  it('puts people, salary changes and records together', () => {
    const list = buildPeople(
      {
        people: [
          { staff_id: 's1', since: '2026-09-01', updated_at: 'u1' },
          { staff_id: 's2', since: '2026-09-01', updated_at: 'u2' },
        ],
        terms: [
          { staff_id: 's1', from_month: '2027-01-01', stopped: true, stopped_on: '2026-12-31', basic: 350, housing: 0, transport: 0, other_allowance: 0, pay_day: 25, timing: 'same' },
          { staff_id: 's1', from_month: '2026-09-01', stopped: false, stopped_on: null, basic: '300.125', housing: 50, transport: 10.5, other_allowance: 1, pay_day: 25, timing: 'next' },
          { staff_id: 'gone', from_month: '2026-09-01', stopped: false, basic: 1, housing: 0, transport: 0, other_allowance: 0, pay_day: 25, timing: 'same' },
        ],
        items: [
          { id: 'i2', staff_id: 's1', month: '2026-12-01', kind: 'bonus', amount: 5, given_on: null, note: null, created_at: '2', created_by: null },
          { id: 'i1', staff_id: 's1', month: '2026-12-01', kind: 'advance', amount: '20.5', given_on: '2026-12-02', note: 'Cash', created_at: '1', created_by: 'sara' },
        ],
      },
      KWD,
    );
    expect(list).toHaveLength(1); // s2 has no salary yet, so nothing is counted for them
    expect(list[0].terms[0]).toEqual({ fromMonth: '2026-09', stopped: false, stoppedOn: null, basic: 300125, housing: 50000, transport: 10500, other: 1000, payDay: 25, timing: 'next' });
    expect(list[0].items.map((i) => [i.id, i.amount, i.note, i.createdBy])).toEqual([['i1', 20500, 'Cash', 'sara'], ['i2', 5000, '', null]]);
    expect(stopOf(list[0])).toEqual({ lastMonth: '2026-12', lastDay: '2026-12-31' });
    expect(termsIn(list[0], '2027-01')).toBeNull();
  });
});

describe('searching', () => {
  it('finds people by name, job title or phone', () => {
    const s = { name: 'أحمد علي', job_title: 'Senior Technician', phone: '+96550001234' };
    for (const q of ['', 'احمد', 'technician', '5000 1234', '050001', '+965 5000']) expect(matchesPerson(s, q), q).toBe(true);
    for (const q of ['ravi', '999', '12']) expect(matchesPerson(s, q), q).toBe(false);
  });
});
