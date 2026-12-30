// Staff & Payroll: who is paid, how much, and which month's profit each salary comes off.
// Kept apart from the screens so every rule can be tested. supabase/12_payroll.sql follows the same rules.
//
// 1. Each person on payroll has exactly one salary per company month (see months.js).
// 2. It comes off that month's profit once, by itself:
//    - timing "same" (paid in the same month): on the pay day;
//    - timing "next" (paid after the month ends): on the last day of the month that was worked.
//    If the pay day only comes after the month has ended (the month ends on the 25th and salaries
//    are paid on the 28th), it also comes off on the last day: that is the month it was earned in.
// 3. A new salary starts from a month. Older months keep the salary they had.
// 4. For one month only: a different salary, a bonus, overtime or a deduction.
// 5. An advance is part of the salary paid early. It never adds to the cost: it only lowers
//    what is left to pay that month.
//
// All money is in whole minor units (fils, halalas, cents), so totals never drift.
import { isDateKey } from './dispatch.js';
import { exactMinor } from './invoices.js';
import { normalizeText } from './leads.js';
import { toDecimalString, toMinor, sumMinor } from './money.js';
import { addMonths, dayOfMonth, monthOf, monthSpan } from './months.js';
import { findSameName, validateStaff } from './staff.js';
import { addDays } from './time.js';

export const TIMINGS = ['same', 'next'];
/** One-month records. "salary" replaces the normal salary of that month only. */
export const ITEM_KINDS = ['bonus', 'overtime', 'deduction', 'advance', 'salary'];
export const AMOUNT_KEYS = ['basic', 'housing', 'transport', 'other'];
export const TABS = ['on', 'stopped', 'off'];
export const FIRST_SINCE = '2000-01-01';
/** How far ahead a month can be chosen for a raise, a bonus and so on. */
export const MONTHS_AHEAD = 12;
export const MAX_JOB_TITLE = 60;
export const MAX_NOTE = 300;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const maxMoney = (currency) => toMinor('99999999999', currency);
const byMonth = (a, b) => a.fromMonth.localeCompare(b.fromMonth);

// ---------- Reading what the database sends ----------

export function buildPeople({ people, terms, items }, currency) {
  const money = (value) => toMinor(value ?? 0, currency) ?? 0;
  const byId = new Map(people.map((p) => [p.staff_id, { id: p.staff_id, since: p.since, updatedAt: p.updated_at, terms: [], items: [] }]));
  for (const t of terms) {
    byId.get(t.staff_id)?.terms.push({
      fromMonth: t.from_month.slice(0, 7),
      stopped: t.stopped === true,
      stoppedOn: t.stopped_on || null,
      basic: money(t.basic),
      housing: money(t.housing),
      transport: money(t.transport),
      other: money(t.other_allowance),
      payDay: t.pay_day,
      timing: t.timing === 'next' ? 'next' : 'same',
    });
  }
  for (const i of items) {
    byId.get(i.staff_id)?.items.push({
      id: i.id,
      month: i.month.slice(0, 7),
      kind: i.kind,
      amount: money(i.amount),
      givenOn: i.given_on || null,
      note: i.note || '',
      createdAt: i.created_at || '',
      createdBy: i.created_by || null,
    });
  }
  // Nobody is on payroll without a salary: a half-read person is left out rather than shown wrong.
  const list = [...byId.values()].filter((p) => p.terms.length > 0);
  for (const p of list) {
    p.terms.sort(byMonth);
    p.items.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }
  return list;
}

// ---------- When a salary comes off the profit ----------

/** Basic salary plus allowances. */
export function salaryOf(terms) {
  return terms.basic + terms.housing + terms.transport + terms.other;
}

/**
 * The days that matter for one month's salary:
 * first, last: the company month. off: the day it comes off the profit. payOn: the day it is paid.
 */
export function payDates(month, { timing, payDay }, startDay = 1) {
  const { first, last } = monthSpan(month, startDay);
  if (timing === 'next') {
    // The first pay day after the month has ended.
    const ends = last.slice(0, 7);
    const payOn = dayOfMonth(ends, payDay);
    return { first, last, off: last, payOn: payOn > last ? payOn : dayOfMonth(addMonths(ends, 1), payDay) };
  }
  let payOn = dayOfMonth(month, payDay);
  if (payOn < first) payOn = dayOfMonth(addMonths(month, 1), payDay);
  return { first, last, off: payOn < last ? payOn : last, payOn };
}

/** True when the pay day always comes after the month has ended, so the two timings give the same result. */
export function paysAfterMonth(payDay, startDay = 1) {
  return startDay > 15 && payDay >= startDay;
}

/** The first month with a salary for someone on payroll since a day: the first one that comes off on or after it. */
export function firstMonthFor(since, terms, startDay = 1) {
  const month = monthOf(since, startDay);
  return payDates(month, terms, startDay).off >= since ? month : addMonths(month, 1);
}

/**
 * How much of a month somebody worked: { worked, days }, or null when it was all of it.
 * from: the day they started. to: their last day. Used to suggest a part salary.
 */
export function workedShare(month, startDay, { from = null, to = null }) {
  const { first, last } = monthSpan(month, startDay);
  const a = from && from > first ? from : first;
  const b = to && to < last ? to : last;
  if (a > b || (a === first && b === last)) return null;
  const count = (x, y) => Math.round((Date.parse(y) - Date.parse(x)) / 86400000) + 1;
  return { worked: count(a, b), days: count(first, last) };
}

/** A share of an amount, e.g. 21 of 30 days, rounded to the currency. */
export function shareOf(amount, { worked, days }) {
  return Math.round((amount * worked) / days);
}

// ---------- One person ----------

export const firstMonthOf = (person) => person.terms[0].fromMonth;
const lastTerms = (person) => person.terms[person.terms.length - 1];

/** The salary in force that month, or null: not on payroll yet, or stopped. */
export function termsIn(person, month) {
  let found = null;
  for (const t of person.terms) {
    if (t.fromMonth > month) break;
    found = t;
  }
  return found && !found.stopped ? found : null;
}

/** The same amounts, pay day and timing? Used to skip a "raise" that changes nothing. */
export function sameTerms(a, b) {
  return [...AMOUNT_KEYS, 'payDay', 'timing'].every((key) => a[key] === b[key]);
}

/** "on": has a salary that month. "later": it starts after it. "stopped": not paid any more. */
export function stateIn(person, month) {
  if (month < firstMonthOf(person)) return 'later';
  return termsIn(person, month) ? 'on' : 'stopped';
}

/** When payroll was stopped for good: { lastMonth, lastDay }, or null. */
export function stopOf(person) {
  const t = lastTerms(person);
  return t.stopped ? { lastMonth: addMonths(t.fromMonth, -1), lastDay: t.stoppedOn } : null;
}

/**
 * One person's salary for one month, or null when they have none.
 * cost: what it takes off the profit. left: what is still to be handed over on the pay day.
 * counted: already off the profit. paid: the pay day has come.
 */
export function personMonth(person, month, { startDay = 1, today }) {
  const terms = termsIn(person, month);
  if (!terms) return null;
  const dates = payDates(month, terms, startDay);
  const items = person.items.filter((i) => i.month === month);
  const total = (kind) => sumMinor(items.filter((i) => i.kind === kind).map((i) => i.amount));
  const changed = items.find((i) => i.kind === 'salary') || null;
  const normal = salaryOf(terms);
  const salary = changed ? changed.amount : normal;
  const bonus = total('bonus');
  const overtime = total('overtime');
  const deduction = total('deduction');
  const advance = total('advance');
  const cost = Math.max(0, salary + bonus + overtime - deduction);
  return {
    id: `${person.id}:${month}`,
    personId: person.id,
    month,
    ...dates,
    terms,
    items,
    normal,
    changed: Boolean(changed),
    salary,
    bonus,
    overtime,
    deduction,
    cost,
    advance,
    left: Math.max(0, cost - advance),
    counted: dates.off <= today,
    paid: dates.payOn <= today,
  };
}

/** Every month with a salary up to a month (included), newest first. */
export function personMonths(person, until, ctx) {
  const out = [];
  for (let m = until; m >= firstMonthOf(person); m = addMonths(m, -1)) {
    const line = personMonth(person, m, ctx);
    if (line) out.push(line);
  }
  return out;
}

/** The first salary that has not come off the profit yet, or null (stopped). */
export function upcoming(person, { startDay = 1, today }) {
  const now = monthOf(today, startDay);
  const start = firstMonthOf(person) > now ? firstMonthOf(person) : now;
  // This month's salary may already be off, and someone may come back after a gap.
  const until = [addMonths(now, 1), lastTerms(person).fromMonth].sort().pop();
  for (let m = start; m <= until || m === start; m = addMonths(m, 1)) {
    const line = personMonth(person, m, { startDay, today });
    if (line && !line.counted) return line;
  }
  return null;
}

// ---------- The whole company ----------

/**
 * Everyone's salaries for one month. cost = counted + coming.
 * counted: what the month's profit has lost so far. coming: what will still come off it.
 * left: what is still to be handed over, after advances.
 */
export function payrollMonth(people, month, ctx) {
  const lines = people.map((p) => personMonth(p, month, ctx)).filter(Boolean);
  const cost = sumMinor(lines.map((l) => l.cost));
  const counted = sumMinor(lines.filter((l) => l.counted).map((l) => l.cost));
  const waiting = lines.filter((l) => !l.counted && l.cost > 0).map((l) => l.off).sort();
  const unpaid = lines.filter((l) => !l.paid && l.left > 0);
  return {
    lines,
    cost,
    counted,
    coming: cost - counted,
    // The days the rest comes off: the same day when everyone has the same pay day.
    nextOff: waiting[0] || null,
    lastOff: waiting[waiting.length - 1] || null,
    advance: sumMinor(lines.map((l) => l.advance)),
    left: sumMinor(unpaid.map((l) => l.left)),
    leftCount: unpaid.length,
  };
}

/** The nearest day somebody is to be paid (today included): { date, amount, count }, or null. */
export function nextPayDay(people, { startDay = 1, today }) {
  const now = monthOf(today, startDay);
  let best = null;
  // A salary paid after its month ends can still be due from last month.
  for (const month of [addMonths(now, -1), now, addMonths(now, 1)]) {
    for (const p of people) {
      const line = personMonth(p, month, { startDay, today });
      if (!line || line.payOn < today || line.left === 0) continue;
      if (!best || line.payOn < best.date) best = { date: line.payOn, amount: 0, count: 0 };
      if (line.payOn === best.date) {
        best.amount += line.left;
        best.count += 1;
      }
    }
  }
  return best;
}

// ---------- What a change would do (the database does the same) ----------

/**
 * A new salary from a month on. For the first salary the "payroll since" day can change too,
 * and then the first month is worked out again.
 */
export function withTerms(person, { fromMonth, terms, since = null }, startDay = 1) {
  const [first, ...rest] = person.terms;
  const row = { ...terms, stopped: false, stoppedOn: null };
  if (fromMonth !== first.fromMonth) {
    return { ...person, terms: [...person.terms.filter((t) => t.fromMonth !== fromMonth), { ...row, fromMonth }].sort(byMonth) };
  }
  const day = since || person.since;
  // Changing only the amounts never moves the first month.
  const sameDates = day === person.since && terms.payDay === first.payDay && terms.timing === first.timing;
  const start = sameDates ? first.fromMonth : firstMonthFor(day, terms, startDay);
  return { ...person, since: day, terms: [{ ...row, fromMonth: start }, ...rest], items: person.items.filter((i) => i.month >= start) };
}

/** Takes a salary change (or a stop) away again: the salary before it carries on. Never the first one. */
export function withoutTerms(person, fromMonth) {
  const after = { ...person, terms: person.terms.filter((t, i) => i === 0 || t.fromMonth !== fromMonth) };
  // Without "came back in March", records from March on have no salary to belong to.
  return { ...after, items: person.items.filter((i) => i.month < fromMonth || termsIn(after, i.month)) };
}

/**
 * Stop from now. lastMonth is the last month with a salary; older months stay the same.
 * amount: that month's salary when it is not the normal one, or null.
 * Someone already stopped gets the new last day instead of the old one.
 */
export function withStop(person, { lastDay, lastMonth, amount = null }) {
  const terms = lastTerms(person).stopped ? person.terms.slice(0, -1) : person.terms;
  const kept = terms.filter((t) => t.fromMonth <= lastMonth);
  const items = person.items.filter((i) => i.month <= lastMonth && !(i.kind === 'salary' && i.month === lastMonth));
  if (amount !== null) items.push({ id: 'last', month: lastMonth, kind: 'salary', amount, givenOn: null, note: '', createdAt: '' });
  return { ...person, terms: [...kept, { ...kept[kept.length - 1], fromMonth: addMonths(lastMonth, 1), stopped: true, stoppedOn: lastDay }], items };
}

/** Adds a one-month record, or replaces one. A month has only one changed salary. */
export function withItem(person, item) {
  const others = person.items.filter((i) => i.id !== item.id && !(item.kind === 'salary' && i.kind === 'salary' && i.month === item.month));
  return { ...person, items: [...others, item] };
}

export function withoutItem(person, id) {
  return { ...person, items: person.items.filter((i) => i.id !== id) };
}

/** One-month records a change would delete (they belong to months without a salary any more). */
export function lostItems(before, after) {
  const kept = new Set(after.items.map((i) => i.id));
  return before.items.filter((i) => !kept.has(i.id) && !(i.kind === 'salary' && after.items.some((k) => k.kind === 'salary' && k.month === i.month)));
}

/**
 * The months whose profit a change touches: [{ month, from, to }], oldest first.
 * Only salaries that have already come off count. before or after is null for an added or deleted person.
 */
export function changedMonths(before, after, { startDay = 1, today }) {
  const counted = (person, month) => {
    const line = person && personMonth(person, month, { startDay, today });
    return line && line.counted ? line.cost : 0;
  };
  const out = [];
  const until = monthOf(today, startDay);
  for (let m = [before, after].filter(Boolean).map(firstMonthOf).sort()[0]; m && m <= until; m = addMonths(m, 1)) {
    const from = counted(before, m);
    const to = counted(after, m);
    if (from !== to) out.push({ month: m, from, to });
  }
  return out;
}

/**
 * The first month that does not add up, or null. need: the least that month's pay can be before
 * deductions, because that much is already taken off or paid early.
 */
export function badMonth(person) {
  for (const month of [...new Set(person.items.map((i) => i.month))].sort()) {
    const line = personMonth(person, month, { today: FIRST_SINCE });
    if (!line) return { month, need: 0 };
    const need = line.deduction + line.advance;
    if (line.salary + line.bonus + line.overtime < need) return { month, need };
  }
  return null;
}

// ---------- Forms ----------

export function emptyTermsForm(defaults = {}) {
  return { basic: '', housing: '', transport: '', other: '', payDay: '', timing: 'same', ...defaults };
}

export function termsToForm(terms, currency) {
  const text = (v) => (v ? toDecimalString(v, currency) : '');
  return {
    basic: toDecimalString(terms.basic, currency),
    housing: text(terms.housing),
    transport: text(terms.transport),
    other: text(terms.other),
    payDay: String(terms.payDay),
    timing: terms.timing,
  };
}

/** The pay day most people have now, to fill in the next person's form. '' when nobody is on payroll. */
export function usualPayDay(people) {
  const count = new Map();
  for (const p of people) {
    const { payDay } = lastTerms(p);
    count.set(payDay, (count.get(payDay) || 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? String(best[0]) : '';
}

/** What is typed so far (empty or wrong boxes count as 0), for the live preview. */
export function typedTerms(form, currency) {
  const amounts = Object.fromEntries(AMOUNT_KEYS.map((k) => [k, exactMinor(form[k] ?? '', currency) || 0]));
  return { ...amounts, payDay: Number(form.payDay) || 0, timing: form.timing === 'next' ? 'next' : 'same' };
}

/** An amount box. Returns { amount } in minor units or { error }. */
function readAmount(text, currency, { zero = true } = {}) {
  if (!String(text ?? '').trim()) return { error: 'errors.required' };
  const amount = exactMinor(text, currency);
  if (amount === null || amount > maxMoney(currency) || (amount === 0 && !zero)) return { error: 'errors.invalidAmount' };
  return { amount };
}

/** Checks a salary form. Returns { errors } or { terms } (amounts in minor units). */
export function validateTerms(form, currency) {
  const errors = {};
  for (const key of AMOUNT_KEYS) {
    if (key !== 'basic' && !String(form[key] ?? '').trim()) continue;
    const { error } = readAmount(form[key], currency);
    if (error) errors[key] = error;
  }
  const payDay = Number(form.payDay);
  if (!form.payDay) errors.payDay = 'errors.required';
  else if (!Number.isInteger(payDay) || payDay < 1 || payDay > 31) errors.payDay = 'payroll.errors.payDay';
  if (!TIMINGS.includes(form.timing)) errors.timing = 'errors.required';
  return Object.keys(errors).length ? { errors } : { terms: typedTerms(form, currency) };
}

/** Salary terms the way the database takes them. */
export function termsToRow(terms, currency) {
  return {
    basic: toDecimalString(terms.basic, currency),
    housing: toDecimalString(terms.housing, currency),
    transport: toDecimalString(terms.transport, currency),
    other_allowance: toDecimalString(terms.other, currency),
    pay_day: terms.payDay,
    timing: terms.timing,
  };
}

/** "Payroll since": a real day, not before 2000 and at most a year ahead. Returns an error key or null. */
export function sinceError(since, today) {
  if (!since) return 'errors.required';
  if (!isDateKey(since)) return 'errors.invalidDate';
  return since < FIRST_SINCE || since > addDays(today, 366) ? 'payroll.errors.since' : null;
}

/**
 * The salary for a month that was only partly worked. choice: "full", "part" (by days) or "other" (typed).
 * Returns { amount } where null is the normal salary, or { choiceError } or { amountError }.
 */
export function readPart({ choice, typed }, { normal, share, currency }) {
  if (choice === 'full') return { amount: null };
  if (choice === 'part' && share) return { amount: shareOf(normal, share) };
  if (choice !== 'other') return { choiceError: 'payroll.errors.choose' };
  const { amount, error } = readAmount(typed, currency);
  if (error) return { amountError: error };
  return { amount: amount === normal ? null : amount };
}

/**
 * Checks "Add to payroll". form.staffId is a person already in the team, or '' for a new person.
 * onPayroll: a Set of ids already on payroll, so nobody is added twice.
 * Returns { errors, sameName? } or { staffId, person, since, terms, firstMonth, firstAmount }.
 */
export function validatePerson(form, { currency, staff, onPayroll, today, startDay = 1 }) {
  const errors = {};
  let person = null;
  let sameName = null;
  const jobTitle = form.jobTitle.trim().replace(/\s+/g, ' ');
  if (jobTitle.length > MAX_JOB_TITLE) errors.jobTitle = 'errors.tooLong';
  if (form.isNew) {
    const checked = validateStaff(form, staff);
    if (checked.row) person = { ...checked.row, job_title: jobTitle || null, is_technician: form.isTechnician === true };
    else Object.assign(errors, checked.errors);
    if (errors.name === 'errors.duplicateName') {
      sameName = findSameName(staff, form.name);
      errors.name = onPayroll.has(sameName.id) ? 'errors.payrollExists' : 'payroll.errors.inTeam';
    }
  } else if (!staff.some((s) => s.id === form.staffId)) errors.staffId = 'payroll.errors.choosePerson';
  else if (onPayroll.has(form.staffId)) errors.staffId = 'errors.payrollExists';
  else person = { job_title: jobTitle || null };

  const wrongDay = sinceError(form.since, today);
  if (wrongDay) errors.since = wrongDay;
  const checkedTerms = validateTerms(form, currency);
  if (checkedTerms.errors) Object.assign(errors, checkedTerms.errors);
  if (wrongDay || checkedTerms.errors) return { errors, sameName };

  const { terms } = checkedTerms;
  const firstMonth = firstMonthFor(form.since, terms, startDay);
  const share = workedShare(firstMonth, startDay, { from: form.since });
  // Someone who worked the whole first month simply gets the normal salary.
  const part = share ? readPart({ choice: form.firstChoice, typed: form.firstAmount }, { normal: salaryOf(terms), share, currency }) : { amount: null };
  if (part.choiceError) errors.firstChoice = part.choiceError;
  if (part.amountError) errors.firstAmount = part.amountError;
  if (Object.keys(errors).length) return { errors, sameName };
  return { staffId: form.isNew ? null : form.staffId, person, since: form.since, terms, firstMonth, firstAmount: part.amount };
}

/** What a person not saved yet would look like, for the preview. */
export function draftPerson({ since, terms, firstMonth, firstAmount = null }) {
  const person = { id: 'new', since, updatedAt: null, terms: [{ ...terms, fromMonth: firstMonth, stopped: false, stoppedOn: null }], items: [] };
  return firstAmount === null ? person : withItem(person, { id: 'first', month: firstMonth, kind: 'salary', amount: firstAmount, givenOn: null, note: '', createdAt: '' });
}

/**
 * Checks a new salary. form.fromMonth is the month it starts in; for the first salary form.since can change too.
 * Returns { errors, month?, need? } or { terms, fromMonth, since, after } where after is the person with the change.
 */
export function validateChange(form, person, { currency, startDay = 1, today }) {
  const errors = {};
  const first = firstMonthOf(person);
  const latest = addMonths(monthOf(today, startDay), MONTHS_AHEAD);
  if (form.fromMonth !== first && (!MONTH_RE.test(form.fromMonth || '') || form.fromMonth < first || form.fromMonth > latest)) {
    errors.fromMonth = 'errors.required';
  }
  let since = null;
  if (form.fromMonth === first && form.since !== person.since) {
    since = form.since;
    const wrongDay = sinceError(since, today);
    if (wrongDay) errors.since = wrongDay;
  }
  const checked = validateTerms(form, currency);
  Object.assign(errors, checked.errors);
  if (Object.keys(errors).length) return { errors };
  const after = withTerms(person, { fromMonth: form.fromMonth, terms: checked.terms, since }, startDay);
  // The first salary can't start in, or after, the month of a later change.
  if (after.terms.length > 1 && after.terms[0].fromMonth >= after.terms[1].fromMonth) {
    return { errors: { since: 'payroll.errors.startAfterChange' }, month: after.terms[1].fromMonth };
  }
  const bad = badMonth(after);
  if (bad) return { errors: { basic: 'payroll.errors.belowTaken' }, ...bad };
  return { terms: checked.terms, fromMonth: form.fromMonth, since, after };
}

/**
 * Checks a one-month record. item: the record being changed (its month and kind stay), or null for a new one.
 * Returns { errors, limit? | need?, month? } or { item, after }.
 * limit: the most that still fits. need: the least it can be. Both in minor units.
 */
export function validateItem(form, person, { currency, today }, item = null) {
  const errors = {};
  const kind = item ? item.kind : form.kind;
  const month = item ? item.month : form.month;
  if (!ITEM_KINDS.includes(kind)) errors.kind = 'errors.required';
  if (!MONTH_RE.test(month || '') || !termsIn(person, month)) errors.month = 'payroll.errors.noSalaryMonth';
  const { amount, error } = readAmount(form.amount, currency, { zero: kind === 'salary' });
  if (error) errors.amount = error;
  const givenOn = kind === 'advance' && form.givenOn ? form.givenOn : null;
  if (givenOn && (!isDateKey(givenOn) || givenOn > today || givenOn < FIRST_SINCE)) errors.givenOn = 'errors.invalidDate';
  const note = form.note.trim();
  if (note.length > MAX_NOTE) errors.note = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };

  const next = { id: item?.id || 'new', month, kind, amount, givenOn, note, createdAt: item?.createdAt || '9' };
  const after = withItem(person, next);
  if (!badMonth(after)) return { item: next, after };
  // Too much is taken off, or too little is left to cover what was taken. Say how much would fit.
  const rest = personMonth(withoutItem(person, next.id), month, { today });
  if (kind === 'deduction') return { errors: { amount: 'payroll.errors.deductionTooBig' }, limit: Math.max(0, rest.cost - rest.advance), month };
  if (kind === 'advance') return { errors: { amount: 'payroll.errors.advanceTooBig' }, limit: Math.max(0, rest.cost - rest.advance), month };
  const others = (kind === 'salary' ? 0 : rest.salary) + rest.bonus + rest.overtime;
  return { errors: { amount: 'payroll.errors.belowTaken' }, need: Math.max(0, rest.deduction + rest.advance - others), month };
}

export function itemToRow(item, currency) {
  return { kind: item.kind, month: `${item.month}-01`, amount: toDecimalString(item.amount, currency), given_on: item.givenOn, note: item.note || null };
}

/**
 * The last month with a salary for someone whose last working day is known: { lastMonth, normal, share } or { error }.
 * normal: that month's normal salary. share: how much of the month they worked (null = all of it).
 */
export function lastMonthFor(lastDay, person, { startDay = 1, today }) {
  if (!lastDay) return { error: 'errors.required' };
  if (!isDateKey(lastDay)) return { error: 'errors.invalidDate' };
  if (lastDay < person.since) return { error: 'payroll.errors.lastDayBeforeStart' };
  if (lastDay > addDays(today, 366)) return { error: 'payroll.errors.lastDayTooFar' };
  const first = firstMonthOf(person);
  const month = monthOf(lastDay, startDay);
  // Someone who joined after the pay day and left at once is paid for those days in the first month.
  const lastMonth = month < first ? first : month;
  const open = lastTerms(person).stopped ? withoutTerms(person, lastTerms(person).fromMonth) : person;
  const terms = termsIn(open, lastMonth);
  if (!terms) return { error: 'payroll.errors.lastDayNoSalary' };
  return { lastMonth, normal: salaryOf(terms), share: workedShare(lastMonth, startDay, { from: lastMonth === first ? person.since : null, to: lastDay }) };
}

/**
 * Checks "Stop from now". form: { lastDay, lastChoice, lastAmount }.
 * Returns { errors, month?, need? } or { lastDay, lastMonth, amount, after }.
 */
export function validateStop(form, person, { currency, startDay = 1, today }) {
  const found = lastMonthFor(form.lastDay, person, { startDay, today });
  if (found.error) return { errors: { lastDay: found.error } };
  const { lastMonth, normal, share } = found;
  const part = readPart({ choice: form.lastChoice, typed: form.lastAmount }, { normal, share, currency });
  if (part.choiceError) return { errors: { lastChoice: part.choiceError } };
  if (part.amountError) return { errors: { lastAmount: part.amountError } };
  const after = withStop(person, { lastDay: form.lastDay, lastMonth, amount: part.amount });
  const bad = badMonth(after);
  if (bad) return { errors: { [form.lastChoice === 'other' ? 'lastAmount' : 'lastChoice']: 'payroll.errors.belowTaken' }, ...bad };
  return { lastDay: form.lastDay, lastMonth, amount: part.amount, after };
}

// ---------- Lists ----------

/** Search by name, job title or phone. */
export function matchesPerson(staff, query) {
  const q = normalizeText(query);
  if (!q) return true;
  if (normalizeText(staff.name).includes(q) || normalizeText(staff.job_title).includes(q)) return true;
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  return digits.length >= 3 && String(staff.phone || '').includes(digits);
}
