import { describe, it, expect } from 'vitest';
import { addMonths, companyMonth, dayOfMonth, daysIn, formatSpan, monthFrom, monthLabel, monthOf, monthSpan, monthText, monthsBetween, toStartDay } from './months.js';
import { addDays, monthRange, todayKey } from './time.js';

const KW = 'Asia/Kuwait';

describe('month arithmetic', () => {
  it('moves across years in both directions', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -15)).toBe('2024-12');
    expect(addMonths('2026-03', 0)).toBe('2026-03');
    expect(monthsBetween('2026-11', '2027-01')).toBe(2);
    expect(monthsBetween('2027-01', '2026-11')).toBe(-2);
  });
  it('day 31 is the last day of a short month', () => {
    expect(dayOfMonth('2026-02', 31)).toBe('2026-02-28');
    expect(dayOfMonth('2028-02', 30)).toBe('2028-02-29');
    expect(dayOfMonth('2026-04', 31)).toBe('2026-04-30');
    expect(dayOfMonth('2026-12', 31)).toBe('2026-12-31');
    expect(daysIn('2028-02')).toBe(29);
  });
  it('takes a month from a web address, and this month when it is not a real one', () => {
    expect(monthFrom('2026-11', '2026-12')).toBe('2026-11');
    expect(monthFrom('2026-12', '2026-12')).toBe('2026-12');
    for (const bad of [null, undefined, '', '2026-13', '2026-00', '2026-1', '1999-12', '2026-11-05', 'abc', "2026-11'"]) expect(monthFrom(bad, '2026-12'), String(bad)).toBe('2026-12');
    expect(monthFrom('2027-01', '2026-12')).toBe('2026-12'); // later than this month
    expect(monthFrom('2027-01', '2026-12', '2027-01')).toBe('2027-01'); // unless a later one is allowed
    expect(monthFrom('2027-02', '2026-12', '2027-01')).toBe('2026-12');
  });
  it('a missing or wrong start day counts as the 1st', () => {
    for (const bad of [undefined, null, '', 0, 29, 31, -1, 1.5, 'x']) expect(toStartDay(bad), String(bad)).toBe(1);
    expect(toStartDay('26')).toBe(26);
  });
});

describe('the company month', () => {
  it('starts on the 1st unless the owner changes it', () => {
    expect(monthSpan('2026-12')).toEqual({ first: '2026-12-01', last: '2026-12-31' });
    expect(monthSpan('2028-02', 1)).toEqual({ first: '2028-02-01', last: '2028-02-29' });
    expect(monthOf('2026-12-31')).toBe('2026-12');
  });
  it('start day 26: December is 26 November to 25 December', () => {
    expect(monthSpan('2026-12', 26)).toEqual({ first: '2026-11-26', last: '2026-12-25' });
    expect(monthOf('2026-11-25', 26)).toBe('2026-11');
    expect(monthOf('2026-11-26', 26)).toBe('2026-12');
    expect(monthOf('2026-12-25', 26)).toBe('2026-12');
    expect(monthOf('2026-12-26', 26)).toBe('2027-01');
  });
  it('an early start day keeps the name of the month it starts in', () => {
    expect(monthSpan('2026-12', 5)).toEqual({ first: '2026-12-05', last: '2027-01-04' });
    expect(monthOf('2027-01-04', 5)).toBe('2026-12');
    expect(monthOf('2027-01-05', 5)).toBe('2027-01');
  });
  it('for every start day, each day of 4 years is in exactly one month and nothing is skipped', () => {
    for (let start = 1; start <= 28; start += 1) {
      let previous = monthSpan('2025-12', start);
      for (let month = '2026-01'; month <= '2029-12'; month = addMonths(month, 1)) {
        const span = monthSpan(month, start);
        expect(span.first, `${month}/${start}`).toBe(addDays(previous.last, 1));
        expect(Number(span.first.slice(8)), `${month}/${start}`).toBe(start);
        expect(monthOf(span.first, start)).toBe(month);
        expect(monthOf(span.last, start)).toBe(month);
        expect(monthOf(addDays(span.last, 1), start)).toBe(addMonths(month, 1));
        const days = (Date.parse(span.last) - Date.parse(span.first)) / 86400000 + 1;
        expect(days >= 28 && days <= 31, `${month}/${start}: ${days} days`).toBe(true);
        // The name always fits: about half of the days or more are in the calendar month it is named after.
        let own = 0;
        for (let d = span.first; d <= span.last; d = addDays(d, 1)) if (d.slice(0, 7) === month) own += 1;
        expect(own >= days - own - 1, `${month}/${start}: ${own} of ${days}`).toBe(true);
        previous = span;
      }
    }
  });
  it('knows the current month from the company clock, not the computer clock', () => {
    // 1 January 1:00 AM in Kuwait is still 31 December in London.
    const now = new Date('2026-12-31T22:00:00Z');
    expect(companyMonth(KW, 1, now)).toEqual({ month: '2027-01', first: '2027-01-01', last: '2027-01-31', today: '2027-01-01' });
    // 26 November, 12:30 AM in Kuwait: a month that starts on the 26th has just begun.
    expect(companyMonth(KW, 26, new Date('2026-11-25T21:30:00Z'))).toEqual({ month: '2026-12', first: '2026-11-26', last: '2026-12-25', today: '2026-11-26' });
    expect(companyMonth(KW, 26, new Date('2026-11-25T20:30:00Z')).month).toBe('2026-11');
  });
  it('with start day 1 it gives the same month as before for every day of a year', () => {
    for (let day = '2027-01-01'; day <= '2027-12-31'; day = addDays(day, 1)) {
      const noon = new Date(`${day}T09:00:00Z`);
      const m = companyMonth(KW, 1, noon);
      const { start, end } = monthRange(day.slice(0, 7), KW);
      expect(m.month).toBe(day.slice(0, 7));
      expect(m.first).toBe(todayKey(KW, start));
      expect(m.last).toBe(addDays(todayKey(KW, end), -1));
    }
  });
});

describe('month names on screen', () => {
  it('shows the dates only when the month does not start on the 1st', () => {
    expect(monthLabel('2026-12', 1, 'en')).toEqual({ name: 'December 2026', span: null });
    expect(monthLabel('2026-12', 26, 'en')).toEqual({ name: 'December 2026', span: '26 Nov – 25 Dec 2026' });
    expect(monthLabel('2027-01', 26, 'en').span).toBe('26 Dec 2026 – 25 Jan 2027');
    expect(monthText('2026-12', 1, 'en')).toBe('December 2026');
    expect(monthText('2026-12', 26, 'en')).toBe('December 2026 (26 Nov – 25 Dec 2026)');
  });
  it('uses Arabic month names with Latin digits', () => {
    const ar = monthLabel('2026-12', 26, 'ar');
    expect(ar.name).toContain('ديسمبر');
    expect(ar.span).toContain('نوفمبر');
    expect(formatSpan({ first: '2026-11-26', last: '2026-12-25' }, 'ar')).not.toMatch(/[٠-٩]/);
  });
});
