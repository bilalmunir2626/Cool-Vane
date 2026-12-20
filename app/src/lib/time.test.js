import { afterAll, describe, it, expect } from 'vitest';
import {
  addDays,
  allTimeZones,
  dayRange,
  formatDateTime,
  formatMonth,
  monthKey,
  monthRange,
  normalizeTimeZone,
  offsetLabel,
  offsetMinutes,
  timeZoneForCountry,
  toDateKey,
  todayKey,
  zonedTimeToUtc,
} from './time.js';

const KW = 'Asia/Kuwait'; // UTC+3, no daylight saving
const DXB = 'Asia/Dubai'; // UTC+4
const NY = 'America/New_York'; // has daylight saving

describe('late-night records land on the right day and month', () => {
  it('a job at 11:30 PM on 31 January in Kuwait counts in January', () => {
    const finished = zonedTimeToUtc({ year: 2026, month: 1, day: 31, hour: 23, minute: 30 }, KW);
    expect(finished.toISOString()).toBe('2026-01-31T20:30:00.000Z');
    expect(monthKey(finished, KW)).toBe('2026-01');
    expect(toDateKey(finished, KW)).toBe('2026-01-31');
  });

  it('a job at 12:30 AM on 1 February in Kuwait counts in February (even though it is still January in UTC)', () => {
    const moment = new Date('2026-01-31T21:30:00Z');
    expect(monthKey(moment, KW)).toBe('2026-02');
    expect(toDateKey(moment, KW)).toBe('2026-02-01');
  });

  it('the same moment can be a different day for a Dubai company', () => {
    const moment = new Date('2026-03-31T20:30:00Z'); // 11:30 PM Kuwait, 12:30 AM Dubai
    expect(toDateKey(moment, KW)).toBe('2026-03-31');
    expect(toDateKey(moment, DXB)).toBe('2026-04-01');
  });

  it('end of year works', () => {
    const nye = zonedTimeToUtc({ year: 2026, month: 12, day: 31, hour: 23, minute: 59, second: 59 }, KW);
    expect(monthKey(nye, KW)).toBe('2026-12');
    expect(monthKey(new Date(nye.getTime() + 1000), KW)).toBe('2027-01');
  });
});

describe('month and date ranges for reports', () => {
  it('January in Kuwait starts at 9 PM UTC on 31 December', () => {
    const { start, end } = monthRange('2026-01', KW);
    expect(start.toISOString()).toBe('2025-12-31T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-31T21:00:00.000Z');
  });
  it('December rolls into the next year', () => {
    const { end } = monthRange('2026-12', KW);
    expect(end.toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });
  it('a custom range includes both the first and the last day', () => {
    const { start, end } = dayRange('2026-02-01', '2026-02-28', DXB);
    expect(start.toISOString()).toBe('2026-01-31T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-02-28T20:00:00.000Z');
    const lastMinute = zonedTimeToUtc({ year: 2026, month: 2, day: 28, hour: 23, minute: 59 }, DXB);
    expect(lastMinute >= start && lastMinute < end).toBe(true);
  });
  it('a moment belongs to exactly one month', () => {
    const jan = monthRange('2026-01', KW);
    const feb = monthRange('2026-02', KW);
    expect(jan.end.getTime()).toBe(feb.start.getTime());
  });
  it('handles leap years and month lengths', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('countries with daylight saving', () => {
  it('New York months start at local midnight in winter and summer', () => {
    expect(monthRange('2026-01', NY).start.toISOString()).toBe('2026-01-01T05:00:00.000Z');
    expect(monthRange('2026-07', NY).start.toISOString()).toBe('2026-07-01T04:00:00.000Z');
  });
  it('offsets are right', () => {
    expect(offsetMinutes(new Date('2026-06-01T00:00:00Z'), KW)).toBe(180);
    expect(offsetLabel(KW, new Date('2026-06-01T00:00:00Z'))).toBe('GMT+03:00');
    expect(offsetLabel('Asia/Kathmandu', new Date('2026-06-01T00:00:00Z'))).toBe('GMT+05:45');
  });
});

describe('the computer’s own time zone never changes the answer', () => {
  const original = process.env.TZ;
  afterAll(() => {
    process.env.TZ = original;
  });
  for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Karachi', 'Pacific/Auckland', 'Europe/London']) {
    it(`same results when the computer is set to ${tz}`, () => {
      process.env.TZ = tz;
      expect(monthKey(new Date('2026-01-31T21:30:00Z'), KW)).toBe('2026-02');
      expect(monthRange('2026-01', KW).start.toISOString()).toBe('2025-12-31T21:00:00.000Z');
      expect(todayKey(KW, new Date('2026-12-15T22:00:00Z'))).toBe('2026-12-16');
    });
  }
});

describe('time zone lists and names', () => {
  it('suggests the right zone for Gulf countries', () => {
    expect(timeZoneForCountry('KW')).toBe('Asia/Kuwait');
    expect(timeZoneForCountry('SA')).toBe('Asia/Riyadh');
    expect(timeZoneForCountry('AE')).toBe('Asia/Dubai');
    expect(timeZoneForCountry('XX', 'Europe/Paris')).toBe('Europe/Paris');
  });
  it('turns old names into the names the database knows', () => {
    expect(normalizeTimeZone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(normalizeTimeZone('Europe/Kiev')).toBe('Europe/Kyiv');
    expect(normalizeTimeZone('Asia/Kuwait')).toBe('Asia/Kuwait');
  });
  it('the full list has no old names and no duplicates of the Gulf', () => {
    const list = allTimeZones();
    expect(list.length).toBeGreaterThan(300);
    expect(list).toContain('Asia/Kolkata');
    expect(list).not.toContain('Asia/Calcutta');
    expect(list).not.toContain('Asia/Kuwait');
    expect(list).toContain('UTC');
  });
  it('shows dates in the company zone, in both languages, with Latin digits', () => {
    const moment = new Date('2026-01-31T21:30:00Z');
    expect(formatDateTime(moment, KW, 'en')).toContain('1 Feb 2026');
    const ar = formatDateTime(moment, KW, 'ar');
    expect(ar).toContain('2026');
    expect(ar).not.toMatch(/[٠-٩]/);
    expect(formatMonth('2026-01', 'en')).toBe('January 2026');
    expect(formatMonth('2026-01', 'ar')).toContain('يناير');
  });
});
