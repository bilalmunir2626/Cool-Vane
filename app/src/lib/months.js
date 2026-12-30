// The company's month.
//
// Most companies count a month from the 1st to its last day. Some start it on another day, for
// example the 26th, because that is when they close their books and pay salaries. The owner sets
// the start day in Settings (1 to 28); the end is always the day before the next month starts.
//
// Which name a month gets:
//   start day 1         December = 1 Dec to 31 Dec
//   start day 2 to 15   December = 5 Dec to 4 Jan     (start day 5: named after the month it starts in)
//   start day 16 to 28  December = 26 Nov to 25 Dec   (start day 26: named after the month it ends in)
//
// Months are written "YYYY-MM" and days "YYYY-MM-DD", both in the company's time zone.
import { addDays, formatDateKey, formatMonth, todayKey } from './time.js';

export const MAX_START_DAY = 28; // every month has a 28th, so no month is ever skipped

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** A start day from the database or a form: 1 to 28, anything else counts as 1. */
export function toStartDay(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_START_DAY ? n : 1;
}

/** addMonths('2026-12', 1) -> '2027-01' */
export function addMonths(month, count) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + count;
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
}

/** Whole months from one month to another: monthsBetween('2026-11', '2027-01') -> 2 */
export function monthsBetween(from, to) {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/** How many days a calendar month has. */
export function daysIn(month) {
  return Number(addDays(`${addMonths(month, 1)}-01`, -1).slice(8));
}

/** A day of a calendar month. Day 31 in a shorter month is its last day. */
export function dayOfMonth(month, day) {
  return `${month}-${pad(Math.min(day, daysIn(month)))}`;
}

/** The month in a web address (?month=2026-11). Anything that is not a month, or is after `latest`, gives `current`. */
export function monthFrom(text, current, latest = current) {
  return /^20\d\d-(0[1-9]|1[0-2])$/.test(text || '') && text <= latest ? text : current;
}

/** First and last day of a company month. monthSpan('2026-12', 26) -> 2026-11-26 .. 2026-12-25 */
export function monthSpan(month, startDay = 1) {
  const start = toStartDay(startDay);
  const begins = start > 15 ? addMonths(month, -1) : month;
  const first = dayOfMonth(begins, start);
  return { first, last: addDays(dayOfMonth(addMonths(begins, 1), start), -1) };
}

/** The company month a day belongs to. monthOf('2026-11-28', 26) -> '2026-12' */
export function monthOf(day, startDay = 1) {
  const start = toStartDay(startDay);
  const calendar = day.slice(0, 7);
  const afterStart = Number(day.slice(8)) >= start;
  if (start > 15) return afterStart ? addMonths(calendar, 1) : calendar;
  return afterStart ? calendar : addMonths(calendar, -1);
}

/** The company's month right now: { month, first, last, today }. */
export function companyMonth(timeZone, startDay = 1, now = new Date()) {
  const today = todayKey(timeZone, now);
  const month = monthOf(today, startDay);
  return { month, ...monthSpan(month, startDay), today };
}

/** "26 Nov – 25 Dec 2026". The year shows on both sides only when it changes in between. */
export function formatSpan({ first, last }, lang = 'en') {
  const short = { day: 'numeric', month: 'short' };
  const long = { ...short, year: 'numeric' };
  return `${formatDateKey(first, lang, first.slice(0, 4) === last.slice(0, 4) ? short : long)} – ${formatDateKey(last, lang, long)}`;
}

/**
 * What to call a month on screen: { name: 'December 2026', span: '26 Nov – 25 Dec 2026' }.
 * span is null for normal months (1st to last day), because the name already says it.
 */
export function monthLabel(month, startDay = 1, lang = 'en') {
  return {
    name: formatMonth(month, lang),
    span: toStartDay(startDay) === 1 ? null : formatSpan(monthSpan(month, startDay), lang),
  };
}

/** A month inside a sentence: "December 2026", or "December 2026 (26 Nov – 25 Dec 2026)". */
export function monthText(month, startDay = 1, lang = 'en') {
  const { name, span } = monthLabel(month, startDay, lang);
  return span ? `${name} (${span})` : name;
}
