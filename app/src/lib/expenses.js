// Expenses: what a company pays for besides parts and salaries, and which month's profit each one comes off.
// Kept apart from the screens so every rule can be tested. supabase/13_expenses.sql follows the same rules.
//
// 1. An expense comes off the profit of the company month its date is in (see months.js).
//    Dated last month, last month's profit goes down, not this month's.
// 2. It comes off on its date. A date that has not arrived yet is "still to come".
// 3. Marketing has a line of its own in the monthly profit. Every other category, your own ones too,
//    is in "Other expenses".
// 4. No totals are saved anywhere. Change a date or an amount, or delete an expense, and every month
//    is right again by itself.
//
// All money is in whole minor units (fils, halalas, cents), so totals never drift.
import { isDateKey } from './dispatch.js';
import { daysBetween, exactMinor } from './invoices.js';
import { SOURCES, normalizeText } from './leads.js';
import { sumMinor, toDecimalString, toMinor } from './money.js';
import { addMonths, monthOf, monthSpan, monthsBetween } from './months.js';
import { addDays } from './time.js';

/** The built-in categories, in the order the form offers them. Your own ones come before "other". */
export const CATEGORIES = ['rent', 'fuel', 'vehicles', 'tools', 'marketing', 'government', 'utilities', 'telecom', 'insurance', 'software', 'subcontractors', 'other'];
/** The category with its own line in the monthly profit. */
export const MARKETING = 'marketing';
export const FIRST_DAY = '2000-01-01';
/** How far ahead an expense can be dated, for example a cheque with a later date. Further away is a typing mistake. */
export const MAX_DAYS_AHEAD = 366;
export const MAX_PAID_TO = 120;
export const MAX_NOTE = 300;
/** How many months the small chart shows. */
export const TREND_MONTHS = 6;

const maxMoney = (currency) => toMinor('99999999999', currency);
const amountOf = (expenses) => sumMinor(expenses.map((e) => e.amount));
const newestFirst = (a, b) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

/** What the database sends, as the app uses it: newest first. */
export function buildExpenses(rows, currency) {
  return rows
    .map((r) => ({
      id: r.id,
      spentOn: r.spent_on,
      amount: toMinor(r.amount ?? 0, currency) ?? 0,
      category: r.category,
      source: r.lead_source || null,
      paidTo: r.paid_to || '',
      note: r.note || '',
      createdAt: r.created_at || '',
      createdBy: r.created_by || null,
      updatedAt: r.updated_at || '',
    }))
    .sort(newestFirst);
}

// ---------- Which month, and when ----------

/**
 * Which month's profit a date belongs to, and when it comes off:
 * 'now' (already off this month), 'past' (off an earlier month) or 'later' (on that date, not before).
 */
export function whenItCounts(spentOn, { startDay = 1, today }) {
  const month = monthOf(spentOn, startDay);
  if (spentOn > today) return { month, when: 'later' };
  return { month, when: month < monthOf(today, startDay) ? 'past' : 'now' };
}

/** The date a new expense starts with: today, or a day of the month on screen when that is another month. */
export function startDate(month, { startDay = 1, today }) {
  const { first, last } = monthSpan(month, startDay);
  if (today < first) return first;
  return today > last ? last : today;
}

function split(rows, today) {
  const waiting = rows.filter((e) => e.spentOn > today);
  const total = amountOf(rows);
  const coming = amountOf(waiting);
  const days = waiting.map((e) => e.spentOn).sort();
  return { total, counted: total - coming, coming, nextOn: days[0] || null, lastOn: days[days.length - 1] || null };
}

/**
 * The expenses of one company month, and the same numbers for its two lines in the monthly profit.
 * total = counted + coming. counted: what the profit has lost so far. coming: what will still come off
 * it, between nextOn and lastOn.
 */
export function expensesMonth(expenses, month, { startDay = 1, today }) {
  const { first, last } = monthSpan(month, startDay);
  const rows = expenses.filter((e) => e.spentOn >= first && e.spentOn <= last);
  return {
    rows,
    ...split(rows, today),
    marketing: split(rows.filter((e) => e.category === MARKETING), today),
    other: split(rows.filter((e) => e.category !== MARKETING), today),
  };
}

/**
 * What adding, changing or deleting an expense does to the profit: [{ month, from, to }], the cost
 * before and after, oldest month first. before is null for a new expense, after for a deleted one.
 * An expense that is still to come changes no profit yet.
 */
export function changedMonths(before, after, { startDay = 1, today }) {
  const costIn = (e, month) => (e && e.spentOn <= today && monthOf(e.spentOn, startDay) === month ? e.amount : 0);
  const months = [...new Set([before, after].filter(Boolean).map((e) => monthOf(e.spentOn, startDay)))].sort();
  return months.map((month) => ({ month, from: costIn(before, month), to: costIn(after, month) })).filter((c) => c.from !== c.to);
}

// ---------- The numbers and pictures above the list ----------

/** The months in the small chart: always the same six while you go from one of them to another. */
export function trendMonths(month, current) {
  const back = monthsBetween(month, current);
  const end = back < 0 ? month : addMonths(current, -TREND_MONTHS * Math.floor(back / TREND_MONTHS));
  return Array.from({ length: TREND_MONTHS }, (_, i) => addMonths(end, i + 1 - TREND_MONTHS));
}

/** What each month cost in all: [{ month, total }]. */
export function monthTotals(expenses, months, startDay = 1) {
  const totals = new Map(months.map((m) => [m, 0]));
  for (const e of expenses) {
    const month = monthOf(e.spentOn, startDay);
    if (totals.has(month)) totals.set(month, totals.get(month) + e.amount);
  }
  return months.map((month) => ({ month, total: totals.get(month) }));
}

/**
 * Compared with the month before: { diff, running }, or null when there is nothing to compare with.
 * A month that is still running is compared with the same days of the month before. Against the whole
 * month, every new month would look cheap.
 */
export function compareWithLast(expenses, month, { startDay = 1, today }) {
  const { first, last } = monthSpan(month, startDay);
  if (first > today) return null;
  const running = today < last;
  const before = monthSpan(addMonths(month, -1), startDay);
  const sameDay = addDays(before.first, daysBetween(first, today));
  const until = running && sameDay < before.last ? sameDay : before.last;
  const between = (from, to) => amountOf(expenses.filter((e) => e.spentOn >= from && e.spentOn <= to));
  const earlier = between(before.first, until);
  return earlier === 0 ? null : { diff: between(first, running ? today : last) - earlier, running };
}

/** Where the money went: [{ category, amount, count, share }], the most expensive first. share: 0 to 1. */
export function byCategory(expenses) {
  const found = new Map();
  for (const e of expenses) {
    const c = found.get(e.category) || { category: e.category, amount: 0, count: 0 };
    found.set(e.category, { ...c, amount: c.amount + e.amount, count: c.count + 1 });
  }
  const total = amountOf(expenses);
  return [...found.values()]
    .map((c) => ({ ...c, share: total > 0 ? c.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.category.localeCompare(b.category));
}

// ---------- The list ----------

/**
 * Expenses in groups of one day, in the order they are in: [{ day, total, rows }].
 * all: the whole list, when rows is only one page of it. The total is then still of the whole day.
 */
export function groupByDay(rows, all = rows) {
  const totals = new Map();
  for (const e of all) totals.set(e.spentOn, (totals.get(e.spentOn) || 0) + e.amount);
  const groups = [];
  for (const e of rows) {
    const last = groups[groups.length - 1];
    if (last?.day === e.spentOn) last.rows.push(e);
    else groups.push({ day: e.spentOn, total: totals.get(e.spentOn), rows: [e] });
  }
  return groups;
}

const latinNumber = (s) =>
  s
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/٫/g, '.')
    .replace(/[\s,]/g, '');

/** Search by who was paid, the note, the amount ("25.5" finds 25.500) or the names on screen (category, lead source). */
export function matchesExpense(expense, query, currency, names = []) {
  const q = normalizeText(query);
  if (!q) return true;
  if ([expense.paidTo, expense.note, ...names].some((text) => normalizeText(text).includes(q))) return true;
  const number = latinNumber(q);
  return /^\d+\.?\d*$/.test(number) && toDecimalString(expense.amount, currency).startsWith(number);
}

/** An expense with the same day, amount and category: often the same receipt entered twice. */
export function findSame(expenses, { spentOn, amount, category }, exceptId = null) {
  return expenses.find((e) => e.id !== exceptId && e.spentOn === spentOn && e.amount === amount && e.category === category) || null;
}

/** Who was paid in this category before, the latest first. Offered under "Paid to", so nobody types it twice. */
export function recentPayees(expenses, category, limit = 4) {
  const names = new Map();
  for (const e of expenses) {
    const key = normalizeText(e.paidTo);
    if (e.category === category && key && !names.has(key)) names.set(key, e.paidTo);
  }
  return [...names.values()].slice(0, limit);
}

/** The months to choose from: a year back, or from the first expense when that is longer ago. */
export function monthChoices({ first, last }, current, startDay = 1) {
  const from = addMonths(current, -11);
  const oldest = first ? monthOf(first, startDay) : from;
  const newest = last ? monthOf(last, startDay) : current;
  return { from: oldest < from ? oldest : from, to: newest > current ? newest : current };
}

// ---------- The form ----------

/** An id made before saving, so that trying again after a lost connection never adds the same expense twice. */
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Only https pages and localhost have randomUUID. A phone that opens the app by a local address does not.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function emptyExpenseForm(spentOn, category = '') {
  return { amount: '', category, source: '', spentOn, paidTo: '', note: '' };
}

export function expenseToForm(expense, currency) {
  const { category, source, spentOn, paidTo, note } = expense;
  return { amount: toDecimalString(expense.amount, currency), category, source: source || '', spentOn, paidTo, note };
}

/**
 * Checks the form. Returns { errors } or { expense } (the amount in minor units).
 * custom: the company's own options from Settings. old: the expense being changed. What it already has
 * is always accepted.
 */
export function validateExpense(form, { currency, today, custom = [], old = null }) {
  const errors = {};
  const own = (kind, id) => custom.some((o) => o.kind === kind && o.id === id);

  const amount = exactMinor(form.amount, currency);
  if (!String(form.amount ?? '').trim()) errors.amount = 'errors.required';
  else if (amount === null || amount === 0 || amount > maxMoney(currency)) errors.amount = 'errors.invalidAmount';

  const { category, spentOn } = form;
  if (!category) errors.category = 'expenses.errors.category';
  else if (!CATEGORIES.includes(category) && !own('expense_category', category) && category !== old?.category) errors.category = 'errors.invalidOption';

  // Only marketing has a lead source. When the category changes, the source goes.
  const source = category === MARKETING && form.source ? form.source : null;
  if (source && !SOURCES.includes(source) && !own('lead_source', source) && source !== old?.source) errors.source = 'errors.invalidOption';

  if (!spentOn) errors.spentOn = 'errors.required';
  else if (!isDateKey(spentOn) || spentOn < FIRST_DAY) errors.spentOn = 'errors.invalidDate';
  else if (spentOn > addDays(today, MAX_DAYS_AHEAD)) errors.spentOn = 'expenses.errors.tooFar';

  const paidTo = form.paidTo.replace(/\s+/g, ' ').trim();
  if (paidTo.length > MAX_PAID_TO) errors.paidTo = 'errors.tooLong';
  const note = form.note.trim();
  if (note.length > MAX_NOTE) errors.note = 'errors.tooLong';

  return Object.keys(errors).length ? { errors } : { expense: { amount, category, source, spentOn, paidTo, note } };
}

/** An expense the way the database takes it. */
export function expenseToRow({ amount, category, source, spentOn, paidTo, note }, currency) {
  return { spent_on: spentOn, amount: toDecimalString(amount, currency), category, lead_source: source, paid_to: paidTo || null, note: note || null };
}
