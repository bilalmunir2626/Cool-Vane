// Dates and times in the COMPANY's time zone, never the computer's.
//
// Rules used everywhere in the app:
// 1. The database stores every moment in UTC (Postgres "timestamptz").
// 2. Each company has a time zone (e.g. Asia/Kuwait). "Today", "this month",
//    report date ranges and every date shown on screen use that zone.
// 3. So a job finished at 11:30 PM in Kuwait on 31 January counts in January,
//    even if the owner opens the report from London, Karachi or New York.

export const DEFAULT_TIME_ZONE = 'Asia/Kuwait';

// Gulf countries each have one time zone and no daylight saving.
export const GULF_TIME_ZONES = ['Asia/Kuwait', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat'];

const COUNTRY_TIME_ZONE = {
  KW: 'Asia/Kuwait',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  QA: 'Asia/Qatar',
  BH: 'Asia/Bahrain',
  OM: 'Asia/Muscat',
  EG: 'Africa/Cairo',
  JO: 'Asia/Amman',
  IQ: 'Asia/Baghdad',
  LB: 'Asia/Beirut',
  SY: 'Asia/Damascus',
  YE: 'Asia/Aden',
  PK: 'Asia/Karachi',
  IN: 'Asia/Kolkata',
  BD: 'Asia/Dhaka',
  LK: 'Asia/Colombo',
  NP: 'Asia/Kathmandu',
  PH: 'Asia/Manila',
  TR: 'Europe/Istanbul',
  GB: 'Europe/London',
};

// Some browsers still use old names. The database knows the current ones.
const OLD_NAMES = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
  'Etc/UTC': 'UTC',
};

export function normalizeTimeZone(tz) {
  return OLD_NAMES[tz] || tz;
}

export function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The computer's own time zone (used only as a starting suggestion). */
export function deviceTimeZone() {
  try {
    return normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Suggested time zone for a country. Countries with several zones fall back to the computer's zone. */
export function timeZoneForCountry(country, fallback = deviceTimeZone()) {
  const tz = COUNTRY_TIME_ZONE[country] || fallback;
  return isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
}

/** Every time zone, current names only, sorted. Gulf zones are listed separately. */
export function allTimeZones() {
  let list = [];
  try {
    list = Intl.supportedValuesOf('timeZone');
  } catch {
    list = [];
  }
  const set = new Set(list.map(normalizeTimeZone).filter(isValidTimeZone));
  set.add('UTC');
  GULF_TIME_ZONES.forEach((z) => set.delete(z));
  return [...set].sort();
}

const partsCache = new Map();
function partsFormatter(tz) {
  if (!partsCache.has(tz)) {
    partsCache.set(
      tz,
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }
  return partsCache.get(tz);
}

/** The wall-clock date and time in a zone for a moment: { year, month, day, hour, minute, second }. */
export function zonedParts(date, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(date))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  if (out.hour === 24) out.hour = 0;
  return out;
}

/** Minutes the zone is ahead of UTC at that moment (Kuwait = 180). */
export function offsetMinutes(date, tz) {
  const d = new Date(date);
  const p = zonedParts(d, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - (d.getTime() - d.getMilliseconds())) / 60000);
}

/**
 * The real moment for a wall-clock time in a zone.
 * zonedTimeToUtc({ year: 2026, month: 1, day: 31, hour: 23, minute: 30 }, 'Asia/Kuwait') -> 2026-01-31T20:30:00Z
 */
export function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0, second = 0 }, tz) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  // Two passes handle daylight-saving changes (not used in the Gulf, but used elsewhere).
  let ts = guess - offsetMinutes(guess, tz) * 60000;
  ts = guess - offsetMinutes(ts, tz) * 60000;
  return new Date(ts);
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** "2026-01-31" for a moment, as a date in the zone. */
export function toDateKey(date, tz) {
  const p = zonedParts(date, tz);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** Today's date in the company's zone, e.g. "2026-12-15". */
export function todayKey(tz, now = new Date()) {
  return toDateKey(now, tz);
}

/** "2026-01" for a moment, as a month in the zone. */
export function monthKey(date, tz) {
  return toDateKey(date, tz).slice(0, 7);
}

function parseDateKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`Bad date: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Adds days to a "YYYY-MM-DD" date (calendar days, no time zone involved). */
export function addDays(key, days) {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * The exact moments a date range covers in the zone, for database queries:
 * created_at >= start AND created_at < end.  Both dates are included.
 * dayRange('2026-01-01', '2026-01-31', 'Asia/Kuwait') -> 2025-12-31T21:00Z .. 2026-01-31T21:00Z
 */
export function dayRange(fromKey, toKey, tz) {
  const start = zonedTimeToUtc(parseDateKey(fromKey), tz);
  const end = zonedTimeToUtc(parseDateKey(addDays(toKey, 1)), tz);
  return { start, end };
}

/** The moments a month covers in the zone. monthRange('2026-01', tz) */
export function monthRange(month, tz) {
  const [y, m] = month.split('-').map(Number);
  const first = `${pad(y, 4)}-${pad(m)}-01`;
  const next = m === 12 ? `${pad(y + 1, 4)}-01-01` : `${pad(y, 4)}-${pad(m + 1)}-01`;
  return { start: zonedTimeToUtc(parseDateKey(first), tz), end: zonedTimeToUtc(parseDateKey(next), tz) };
}

const LOCALES = { en: 'en-GB', ar: 'ar-KW-u-nu-latn' };

/** Show a moment as a date (and time) in the company's zone, in the user's language. */
export function formatDateTime(date, tz, lang = 'en', options = { dateStyle: 'medium', timeStyle: 'short' }) {
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.en, { timeZone: tz, ...options }).format(new Date(date));
}

/**
 * A day with its time, "Fri 1 Jan, 11:38 PM" / "الجمعة، 1 يناير، 11:38 م": always the 12-hour clock, as people in the
 * Gulf say it. day: how to write the day. Leave it out for the time alone.
 */
export function formatMoment(date, tz, lang = 'en', day = {}) {
  const text = formatDateTime(date, tz, lang, { ...day, hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  return text.replace(/\s([ap]m|ص|م)$/, (_, half) => `\u00a0${half.toUpperCase()}`); // never "11:38" on one line and "PM" on the next
}

export function formatDate(date, tz, lang = 'en') {
  return formatDateTime(date, tz, lang, { dateStyle: 'medium' });
}

/** Show a "YYYY-MM-DD" date (already a calendar date, so no zone shift). */
export function formatDateKey(key, lang = 'en', options = { dateStyle: 'medium' }) {
  const { year, month, day } = parseDateKey(key);
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.en, { timeZone: 'UTC', ...options }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** "January 2026" / "يناير 2026" for a "YYYY-MM" month. */
export function formatMonth(month, lang = 'en') {
  return formatDateKey(`${month}-01`, lang, { month: 'long', year: 'numeric' });
}

/** "GMT+03:00" style label for a zone, at the current moment. */
export function offsetLabel(tz, now = new Date()) {
  const mins = offsetMinutes(now, tz);
  const sign = mins >= 0 ? '+' : '-';
  const abs = Math.abs(mins);
  return `GMT${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
