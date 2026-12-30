// Dispatch calendar: days, weeks, times and how jobs sit on the board.
// Pure functions only (no React, no database), so every rule here is covered by tests.
//
// Time rules:
// * A job's day ("scheduled_on") and start time ("start_time") are the COMPANY's own calendar
//   and clock, e.g. 20 Dec at 10:00 in Kuwait. They are never converted with the computer's
//   time zone, so the board looks the same from Kuwait, London or Karachi.
// * Times are kept as minutes after midnight (10:30 -> 630) while working with them.
import { takesJobs } from './staff.js';
import { addDays, zonedParts } from './time.js';

// Same as ACTIVE_STATUSES in jobs.js (kept here so the two files do not import each other).
const ACTIVE_STATUSES = ['scheduled', 'in_progress'];

export const DAY_MINUTES = 1440;
export const SNAP = 15; // drag and drop moves in 15-minute steps
export const MIN_DURATION = 15;
export const DEFAULT_DURATION = 60;
export const DEFAULT_HOURS = { from: 7 * 60, to: 21 * 60 }; // the day view shows 7 AM to 9 PM unless jobs need more
export const UNASSIGNED = 'none'; // lane for jobs with no technician

// ---------- Times ----------

/** "09:30:00" or "09:30" -> 570. Anything else -> null. */
export function parseTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(value).trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59 || (m[3] && Number(m[3]) > 59)) return null;
  return h * 60 + min;
}

/** 570 -> "09:30" (what the database is sent). */
export function timeString(minutes) {
  if (minutes === null || minutes === undefined) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const LOCALES = { en: 'en-US', ar: 'ar-KW-u-nu-latn' };
const timeFormatters = new Map();
function timeFormatter(lang, compact) {
  const key = `${lang}|${compact}`;
  if (!timeFormatters.has(key)) {
    timeFormatters.set(
      key,
      new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.en, { timeZone: 'UTC', hour: 'numeric', minute: compact ? undefined : '2-digit', hour12: true }),
    );
  }
  return timeFormatters.get(key);
}

/**
 * 570 -> "9:30 AM" / "9:30 ص". 12-hour clock, as people in the Gulf say it.
 * compact: on the hour, show "9 AM" (for the hour lines of the calendar).
 * 1440 (end of the day) shows as "12:00 AM".
 */
export function formatTime(minutes, lang = 'en', { compact = false } = {}) {
  if (minutes === null || minutes === undefined) return '';
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const date = new Date(Date.UTC(2000, 0, 1, Math.floor(m / 60), m % 60));
  return timeFormatter(lang, compact && m % 60 === 0).format(date);
}

/** "9:30 AM – 11:00 AM" */
export function formatTimeRange(start, duration, lang = 'en') {
  return `${formatTime(start, lang)} – ${formatTime(start + duration, lang)}`;
}

/** 90 -> { hours: 1, minutes: 30 } (the words come from the translations). */
export function splitDuration(minutes) {
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/** Rounds to the nearest step (15 minutes by default). */
export function snapMinutes(minutes, step = SNAP) {
  return Math.round(minutes / step) * step;
}

/** Keeps a job of this length inside the day: it can start at 0:00 at the earliest and must end by midnight. */
export function clampStart(start, duration, from = 0, to = DAY_MINUTES) {
  const latest = Math.max(from, to - duration);
  return Math.min(Math.max(start, from), latest);
}

/** Choices for the time list: every 15 minutes, 12:00 AM to 11:45 PM. */
export function timeChoices(step = SNAP) {
  return Array.from({ length: DAY_MINUTES / step }, (_, i) => i * step);
}

/** Choices for how long a job takes: 15 minutes to 12 hours. */
export function durationChoices() {
  const list = [];
  for (let m = 15; m <= 240; m += 15) list.push(m);
  for (let m = 270; m <= 720; m += 30) list.push(m);
  return list;
}

/** A job's time on its day: { start, end } in minutes, or null when it has no time. */
export function jobInterval(job) {
  const start = parseTime(job.start_time);
  if (start === null) return null;
  const duration = job.duration_min || DEFAULT_DURATION;
  return { start, end: Math.min(DAY_MINUTES, start + duration) };
}

/** Minutes after midnight right now, on the company's clock. */
export function nowMinutes(timeZone, now = new Date()) {
  const p = zonedParts(now, timeZone);
  return p.hour * 60 + p.minute;
}

// ---------- Days and weeks ----------

// The first day of the week and the weekend, by country (from the Unicode CLDR calendar data).
// Kuwait, Qatar, Bahrain and Oman start on Saturday, Saudi Arabia on Sunday, the UAE on Monday.
const WEEK_STARTS_SAT = new Set(['AF', 'BH', 'DJ', 'DZ', 'EG', 'IQ', 'IR', 'JO', 'KW', 'LY', 'OM', 'QA', 'SD', 'SY']);
const WEEK_STARTS_SUN = new Set([
  'AG', 'AS', 'BD', 'BR', 'BS', 'BT', 'BW', 'BZ', 'CA', 'CO', 'DM', 'DO', 'ET', 'GT', 'GU', 'HK', 'HN', 'ID', 'IL', 'IN', 'IS',
  'JM', 'JP', 'KE', 'KH', 'KR', 'LA', 'MH', 'MM', 'MO', 'MT', 'MX', 'MZ', 'NI', 'NP', 'PA', 'PE', 'PH', 'PK', 'PR', 'PT', 'PY',
  'SA', 'SG', 'SV', 'TH', 'TT', 'TW', 'US', 'VE', 'VI', 'WS', 'YE', 'ZA', 'ZW',
]);
const WEEKEND_FRI_SAT = new Set(['BH', 'DZ', 'EG', 'IL', 'IQ', 'JO', 'KW', 'LY', 'OM', 'QA', 'SA', 'SD', 'SY', 'YE']);
const WEEKEND_OTHER = { AF: [4, 5], IR: [5], IN: [0], UG: [0] };

/** First day of the week for a country: 0 = Sunday … 6 = Saturday. */
export function weekStartDay(country) {
  if (WEEK_STARTS_SAT.has(country)) return 6;
  if (WEEK_STARTS_SUN.has(country)) return 0;
  if (country === 'MV') return 5;
  return 1;
}

/** Weekend days for a country (0 = Sunday … 6 = Saturday). Kuwait: Friday and Saturday. */
export function weekendDays(country) {
  if (WEEKEND_FRI_SAT.has(country)) return [5, 6];
  return WEEKEND_OTHER[country] || [6, 0];
}

/** Day of the week of a "YYYY-MM-DD" day: 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first day of the week that holds this day. */
export function startOfWeek(key, firstDay) {
  return addDays(key, -((dayOfWeek(key) - firstDay + 7) % 7));
}

/** The 7 days of the week that holds this day, in order. */
export function weekDays(key, firstDay) {
  const start = startOfWeek(key, firstDay);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Days shown for a view: day -> [day], week -> its 7 days. */
export function visibleDays(view, key, firstDay) {
  return view === 'week' ? weekDays(key, firstDay) : [key];
}

/** Where "next" and "previous" go: one day, or one week. */
export function stepDate(view, key, direction) {
  return addDays(key, (view === 'week' ? 7 : 1) * direction);
}

export const isDateKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

// ---------- Jobs on the board ----------

/** Jobs that belong on the calendar: everything with a day except cancelled ones. */
export function onCalendar(job) {
  return Boolean(job.scheduled_on) && job.status !== 'cancelled';
}

/** Only jobs that are still to do can be moved; Done jobs stay where they happened. */
export function canMove(job) {
  return ACTIVE_STATUSES.includes(job.status);
}

export const laneOf = (job) => job.technician_id || UNASSIGNED;

/**
 * Rows/columns of the board: "Not assigned" first, then each technician in order.
 * A technician taken off the calendar still appears while they have jobs in view,
 * so a job can never quietly disappear from the board.
 */
export function lanesFor(staff, jobs) {
  const used = new Set(jobs.map((j) => j.technician_id).filter(Boolean));
  const sorted = [...staff].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  const lanes = [{ id: UNASSIGNED, staff: null }];
  for (const s of sorted) if (takesJobs(s) || used.has(s.id)) lanes.push({ id: s.id, staff: s });
  // A job whose technician is not in the list (still loading, or just added elsewhere).
  for (const id of used) if (!lanes.some((l) => l.id === id)) lanes.push({ id, staff: null, unknown: true });
  return lanes;
}

/** Timed jobs first by start time, then jobs with no time; ties by job number. */
export function sortByTime(jobs) {
  return [...jobs].sort((a, b) => {
    const ta = parseTime(a.start_time);
    const tb = parseTime(b.start_time);
    if (ta === null && tb !== null) return 1;
    if (tb === null && ta !== null) return -1;
    return (ta ?? 0) - (tb ?? 0) || a.number - b.number;
  });
}

/** Groups jobs by "lane|day" for the week board. */
export function groupByCell(jobs) {
  const map = new Map();
  for (const j of jobs) {
    const key = `${laneOf(j)}|${j.scheduled_on}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(j);
  }
  for (const [k, list] of map) map.set(k, sortByTime(list));
  return map;
}

/**
 * Side-by-side layout for one technician's day: jobs that overlap share the width.
 * Returns Map id -> { col, cols } (col counts from 0).
 */
export function layoutDay(jobs) {
  const timed = jobs
    .map((j) => ({ job: j, iv: jobInterval(j) }))
    .filter((x) => x.iv)
    .sort((a, b) => a.iv.start - b.iv.start || b.iv.end - a.iv.end || a.job.number - b.job.number);
  const out = new Map();
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const columns = []; // end time of the last job in each column
    const placed = [];
    for (const x of cluster) {
      let col = columns.findIndex((end) => end <= x.iv.start);
      if (col === -1) {
        col = columns.length;
        columns.push(0);
      }
      columns[col] = x.iv.end;
      placed.push([x.job.id, col]);
    }
    for (const [id, col] of placed) out.set(id, { col, cols: columns.length });
    cluster = [];
    clusterEnd = -1;
  };
  for (const x of timed) {
    if (cluster.length && x.iv.start >= clusterEnd) flush();
    cluster.push(x);
    clusterEnd = Math.max(clusterEnd, x.iv.end);
  }
  if (cluster.length) flush();
  return out;
}

/**
 * Jobs that clash: same technician, same day, times overlapping.
 * Returns Map id -> [ids of the jobs it clashes with]. Jobs with no technician or no time never clash.
 */
export function findConflicts(jobs) {
  const groups = new Map();
  for (const j of jobs) {
    if (!j.technician_id || !j.scheduled_on || j.status === 'cancelled') continue;
    const iv = jobInterval(j);
    if (!iv) continue;
    const key = `${j.technician_id}|${j.scheduled_on}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ j, iv });
  }
  const out = new Map();
  for (const list of groups.values()) {
    for (let a = 0; a < list.length; a += 1) {
      for (let b = a + 1; b < list.length; b += 1) {
        if (list[a].iv.start < list[b].iv.end && list[b].iv.start < list[a].iv.end) {
          const ia = list[a].j.id;
          const ib = list[b].j.id;
          out.set(ia, [...(out.get(ia) || []), ib]);
          out.set(ib, [...(out.get(ib) || []), ia]);
        }
      }
    }
  }
  return out;
}

/**
 * The jobs a technician already has at that time (to warn before saving).
 * slot: { technicianId, day, start, duration, exceptId }
 */
export function clashesWith(jobs, { technicianId, day, start, duration, exceptId = null }) {
  if (!technicianId || !day || start === null || start === undefined) return [];
  const end = start + duration;
  return sortByTime(
    jobs.filter((j) => {
      if (j.id === exceptId || j.technician_id !== technicianId || j.scheduled_on !== day || j.status === 'cancelled') return false;
      const iv = jobInterval(j);
      return iv && iv.start < end && start < iv.end;
    }),
  );
}

/** Booked time of a list of jobs (timed ones only), in minutes. */
export function bookedMinutes(jobs) {
  return jobs.reduce((sum, j) => {
    const iv = jobInterval(j);
    return iv ? sum + (iv.end - iv.start) : sum;
  }, 0);
}

/** Hours the day view shows: 7 AM to 9 PM, widened to whole hours so every job fits. */
export function hoursRange(jobs, base = DEFAULT_HOURS) {
  let from = base.from;
  let to = base.to;
  for (const j of jobs) {
    const iv = jobInterval(j);
    if (!iv) continue;
    from = Math.min(from, Math.floor(iv.start / 60) * 60);
    to = Math.max(to, Math.ceil(iv.end / 60) * 60);
  }
  return { from: Math.max(0, from), to: Math.min(DAY_MINUTES, to) };
}

/**
 * Jobs that need a slot: still to do but with no day, or their day has passed.
 */
export function trayGroups(jobs, today) {
  const unscheduled = [];
  const overdue = [];
  for (const j of jobs) {
    if (!ACTIVE_STATUSES.includes(j.status)) continue;
    if (!j.scheduled_on) unscheduled.push(j);
    else if (j.scheduled_on < today) overdue.push(j);
  }
  unscheduled.sort((a, b) => a.number - b.number);
  overdue.sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on) || a.number - b.number);
  return { unscheduled, overdue };
}

/**
 * The fields to save when a job is dropped somewhere. Only what really changes is returned;
 * null means nothing changes.
 * target: { lane, day, start } — start: minutes, null (no time), or undefined (keep the job's time).
 * A job with no day dropped on the "to schedule" tray: { tray: true }.
 */
export function moveChanges(job, target) {
  const next = {};
  if (target.tray) {
    if (job.scheduled_on) next.scheduled_on = null;
    if (job.start_time) next.start_time = null;
    return Object.keys(next).length ? next : null;
  }
  const tech = target.lane === UNASSIGNED ? null : target.lane;
  if (target.lane !== undefined && (job.technician_id || null) !== tech) next.technician_id = tech;
  if (target.day && job.scheduled_on !== target.day) next.scheduled_on = target.day;
  if (target.start !== undefined) {
    const current = parseTime(job.start_time);
    if (target.start === null) {
      if (current !== null) next.start_time = null;
    } else {
      const duration = target.duration ?? job.duration_min ?? DEFAULT_DURATION;
      const start = clampStart(target.start, duration);
      if (current !== start) next.start_time = timeString(start);
    }
  }
  if (target.duration !== undefined && target.duration !== (job.duration_min ?? DEFAULT_DURATION)) next.duration_min = target.duration;
  return Object.keys(next).length ? next : null;
}

/** The job with changes applied, the way it looks on screen before the database answers. */
export function applyChanges(job, changes) {
  const next = { ...job, ...changes };
  if ('start_time' in changes && changes.start_time) next.start_time = `${changes.start_time}:00`.slice(0, 8);
  if ('technician_id' in changes) next.technician = null; // the page shows the name from the technicians list
  return next;
}

/** The fields that put a job back where it was before a move (for "Undo"). */
export function undoChanges(before, changes) {
  const back = {};
  for (const key of Object.keys(changes)) {
    if (key === 'start_time') back.start_time = parseTime(before.start_time) === null ? null : timeString(parseTime(before.start_time));
    else back[key] = before[key] ?? (key === 'duration_min' ? DEFAULT_DURATION : null);
  }
  return back;
}

// ---------- The schedule part of a form ----------

/** Checks day, time and length. Returns { errors } or { value } with database fields. */
export function validateSchedule({ scheduledOn, startTime, duration, technicianId }, staff = []) {
  const errors = {};
  const day = scheduledOn || null;
  if (day && !isDateKey(day)) errors.scheduledOn = 'errors.invalidDate';
  const dur = Number(duration);
  if (!Number.isInteger(dur) || dur < MIN_DURATION || dur > DAY_MINUTES || dur % 5 !== 0) errors.duration = 'dispatch.errors.duration';
  let start = null;
  if (day && startTime !== '' && startTime !== null && startTime !== undefined) {
    start = Number(startTime);
    if (!Number.isInteger(start) || start < 0 || start >= DAY_MINUTES || start % 5 !== 0) errors.startTime = 'dispatch.errors.time';
    else if (!errors.duration && start + dur > DAY_MINUTES) errors.duration = 'dispatch.errors.afterMidnight';
  }
  const tech = technicianId || null;
  if (tech && staff.length && !staff.some((s) => s.id === tech)) errors.technicianId = 'errors.technicianNotFound';
  if (Object.keys(errors).length) return { errors };
  return { value: { scheduled_on: day, start_time: start === null ? null : timeString(start), duration_min: dur, technician_id: tech } };
}
