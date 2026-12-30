import { describe, it, expect } from 'vitest';
import {
  UNASSIGNED,
  applyChanges,
  bookedMinutes,
  clampStart,
  clashesWith,
  dayOfWeek,
  durationChoices,
  findConflicts,
  formatTime,
  formatTimeRange,
  groupByCell,
  hoursRange,
  isDateKey,
  jobInterval,
  lanesFor,
  layoutDay,
  moveChanges,
  nowMinutes,
  parseTime,
  snapMinutes,
  sortByTime,
  startOfWeek,
  stepDate,
  timeChoices,
  timeString,
  trayGroups,
  undoChanges,
  validateSchedule,
  visibleDays,
  weekDays,
  weekStartDay,
  weekendDays,
} from './dispatch.js';

const job = (o) => ({ id: o.id, number: o.number ?? 1, status: 'scheduled', technician_id: null, scheduled_on: '2026-12-20', start_time: null, duration_min: 60, ...o });

describe('times', () => {
  it('reads database times and writes them back', () => {
    expect(parseTime('09:30:00')).toBe(570);
    expect(parseTime('9:05')).toBe(545);
    expect(parseTime('00:00:00')).toBe(0);
    expect(parseTime('23:45:00')).toBe(1425);
    expect(parseTime(null)).toBeNull();
    expect(parseTime('')).toBeNull();
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('10:60')).toBeNull();
    expect(parseTime('ten')).toBeNull();
    expect(timeString(570)).toBe('09:30');
    expect(timeString(0)).toBe('00:00');
    expect(timeString(null)).toBeNull();
    for (const m of timeChoices()) expect(parseTime(timeString(m))).toBe(m);
  });

  it('shows a 12-hour clock in English and Arabic (Latin digits)', () => {
    expect(formatTime(570, 'en')).toBe('9:30 AM');
    expect(formatTime(0, 'en')).toBe('12:00 AM');
    expect(formatTime(720, 'en')).toBe('12:00 PM');
    expect(formatTime(1425, 'en')).toBe('11:45 PM');
    expect(formatTime(1440, 'en')).toBe('12:00 AM');
    expect(formatTime(780, 'en', { compact: true })).toBe('1 PM');
    expect(formatTime(810, 'en', { compact: true })).toBe('1:30 PM');
    expect(formatTime(570, 'ar')).toMatch(/^9:30\s?ص$/);
    expect(formatTime(870, 'ar')).toMatch(/^2:30\s?م$/);
    expect(formatTimeRange(540, 90, 'en')).toBe('9:00 AM – 10:30 AM');
  });

  it('snaps to 15 minutes and keeps jobs inside the day', () => {
    expect(snapMinutes(607)).toBe(600);
    expect(snapMinutes(608)).toBe(615);
    expect(snapMinutes(-4)).toBe(-0);
    expect(clampStart(-30, 60)).toBe(0);
    expect(clampStart(1430, 60)).toBe(1380);
    expect(clampStart(600, 60)).toBe(600);
    expect(clampStart(400, 60, 420, 1260)).toBe(420);
    // A job longer than the visible hours starts at the first one.
    expect(clampStart(500, 900, 420, 1260)).toBe(420);
  });

  it('offers 15-minute times and sensible lengths', () => {
    const times = timeChoices();
    expect(times).toHaveLength(96);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBe(1425);
    const lengths = durationChoices();
    expect(lengths[0]).toBe(15);
    expect(lengths).toContain(60);
    expect(lengths).toContain(90);
    expect(lengths.at(-1)).toBe(720);
    expect(lengths.every((m) => m % 15 === 0)).toBe(true);
  });

  it('job interval uses 60 minutes when the length is missing, and never passes midnight', () => {
    expect(jobInterval(job({ id: 'a', start_time: '10:00:00', duration_min: null }))).toEqual({ start: 600, end: 660 });
    expect(jobInterval(job({ id: 'a', start_time: '23:00:00', duration_min: 120 }))).toEqual({ start: 1380, end: 1440 });
    expect(jobInterval(job({ id: 'a' }))).toBeNull();
  });

  it('the "now" line uses the company clock, not the computer', () => {
    // 20:30 UTC is 11:30 PM in Kuwait and 1:30 AM next day in Karachi.
    const at = new Date('2026-12-20T20:30:00Z');
    expect(nowMinutes('Asia/Kuwait', at)).toBe(23 * 60 + 30);
    expect(nowMinutes('Asia/Karachi', at)).toBe(90);
    expect(nowMinutes('Asia/Kathmandu', at)).toBe(2 * 60 + 15);
  });
});

describe('days and weeks', () => {
  it('knows the first day of the week per country', () => {
    expect(weekStartDay('KW')).toBe(6); // Saturday
    expect(weekStartDay('QA')).toBe(6);
    expect(weekStartDay('BH')).toBe(6);
    expect(weekStartDay('OM')).toBe(6);
    expect(weekStartDay('SA')).toBe(0); // Sunday
    expect(weekStartDay('AE')).toBe(1); // Monday
    expect(weekStartDay('GB')).toBe(1);
    expect(weekStartDay('PK')).toBe(0);
    expect(weekStartDay('ZZ')).toBe(1);
  });

  it('matches this browser’s own calendar data where it has it', () => {
    for (const c of ['KW', 'SA', 'AE', 'QA', 'BH', 'OM', 'EG', 'JO', 'IN', 'PK', 'GB', 'US']) {
      const info = new Intl.Locale(`und-${c}`).weekInfo || new Intl.Locale(`und-${c}`).getWeekInfo?.();
      if (!info) continue;
      expect(weekStartDay(c), c).toBe(info.firstDay % 7);
      expect([...weekendDays(c)].sort(), c).toEqual(info.weekend.map((d) => d % 7).sort());
    }
  });

  it('knows the weekend', () => {
    expect(weekendDays('KW')).toEqual([5, 6]);
    expect(weekendDays('SA')).toEqual([5, 6]);
    expect(weekendDays('AE')).toEqual([6, 0]);
  });

  it('builds weeks that start on the right day, across months and years', () => {
    expect(dayOfWeek('2026-12-18')).toBe(5); // Friday
    expect(startOfWeek('2026-12-18', 6)).toBe('2026-12-12'); // Saturday
    expect(startOfWeek('2026-12-19', 6)).toBe('2026-12-19'); // a Saturday is its own week start
    expect(startOfWeek('2026-12-18', 0)).toBe('2026-12-13');
    expect(startOfWeek('2026-12-18', 1)).toBe('2026-12-14');
    expect(weekDays('2027-01-01', 6)).toEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    expect(weekDays('2028-02-29', 1)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05']);
    expect(visibleDays('day', '2026-12-18', 6)).toEqual(['2026-12-18']);
    expect(visibleDays('week', '2026-12-18', 6)).toHaveLength(7);
    expect(stepDate('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(stepDate('week', '2026-12-03', -1)).toBe('2026-11-26');
  });

  it('accepts only real dates', () => {
    expect(isDateKey('2026-12-18')).toBe(true);
    expect(isDateKey('2028-02-29')).toBe(true);
    expect(isDateKey('2027-02-29')).toBe(false);
    expect(isDateKey('2026-13-01')).toBe(false);
    expect(isDateKey('18-12-2026')).toBe(false);
    expect(isDateKey(null)).toBe(false);
  });
});

describe('the board', () => {
  const staff = [
    { id: 's2', name: 'Ravi', position: 2, active: true },
    { id: 's1', name: 'Ahmed', position: 1, active: true },
    { id: 's3', name: 'Old', position: 3, active: false },
  ];

  it('lanes: not assigned first, then technicians in order; inactive only while they have jobs', () => {
    expect(lanesFor(staff, []).map((l) => l.id)).toEqual([UNASSIGNED, 's1', 's2']);
    expect(lanesFor(staff, [job({ id: 'a', technician_id: 's3' })]).map((l) => l.id)).toEqual([UNASSIGNED, 's1', 's2', 's3']);
    const unknown = lanesFor(staff, [job({ id: 'a', technician_id: 'zz' })]);
    expect(unknown.at(-1)).toMatchObject({ id: 'zz', unknown: true });
  });

  it('office staff who are only on payroll have no lane, unless an old job has their name', () => {
    const team = [...staff, { id: 'o1', name: 'Sara', position: 4, active: true, is_technician: false }];
    expect(lanesFor(team, []).map((l) => l.id)).toEqual([UNASSIGNED, 's1', 's2']);
    expect(lanesFor(team, [job({ id: 'a', technician_id: 'o1' })]).map((l) => l.id)).toEqual([UNASSIGNED, 's1', 's2', 'o1']);
  });

  it('sorts timed jobs first, by time, then jobs with no time', () => {
    const list = [job({ id: 'a', number: 3 }), job({ id: 'b', start_time: '13:00:00' }), job({ id: 'c', start_time: '08:00:00' }), job({ id: 'd', number: 1 })];
    expect(sortByTime(list).map((j) => j.id)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('groups jobs into week cells', () => {
    const map = groupByCell([job({ id: 'a', technician_id: 's1' }), job({ id: 'b' }), job({ id: 'c', technician_id: 's1', scheduled_on: '2026-12-21' })]);
    expect(map.get('s1|2026-12-20').map((j) => j.id)).toEqual(['a']);
    expect(map.get(`${UNASSIGNED}|2026-12-20`).map((j) => j.id)).toEqual(['b']);
    expect(map.get('s1|2026-12-21').map((j) => j.id)).toEqual(['c']);
  });

  it('places overlapping jobs side by side, and back-to-back jobs full width', () => {
    const list = [
      job({ id: 'a', start_time: '09:00', duration_min: 120 }),
      job({ id: 'b', start_time: '10:00', duration_min: 60 }),
      job({ id: 'c', start_time: '10:30', duration_min: 60 }),
      job({ id: 'd', start_time: '13:00', duration_min: 60 }),
      job({ id: 'e', start_time: '14:00', duration_min: 30 }),
      job({ id: 'f' }),
    ];
    const lay = layoutDay(list);
    expect(lay.get('a')).toEqual({ col: 0, cols: 3 });
    expect(lay.get('b')).toEqual({ col: 1, cols: 3 });
    expect(lay.get('c')).toEqual({ col: 2, cols: 3 });
    expect(lay.get('d')).toEqual({ col: 0, cols: 1 });
    expect(lay.get('e')).toEqual({ col: 0, cols: 1 });
    expect(lay.has('f')).toBe(false);
    // A free column is reused.
    const lay2 = layoutDay([job({ id: 'a', start_time: '09:00', duration_min: 60 }), job({ id: 'b', start_time: '09:00', duration_min: 180 }), job({ id: 'c', start_time: '10:00', duration_min: 60 })]);
    expect(lay2.get('b').col).toBe(0);
    expect(lay2.get('a').col).toBe(1);
    expect(lay2.get('c')).toEqual({ col: 1, cols: 2 });
  });

  it('finds clashes only for the same technician, same day, overlapping times', () => {
    const list = [
      job({ id: 'a', technician_id: 's1', start_time: '09:00', duration_min: 90 }),
      job({ id: 'b', technician_id: 's1', start_time: '10:00', duration_min: 60 }),
      job({ id: 'c', technician_id: 's1', start_time: '10:30', duration_min: 30 }), // starts as a ends: no clash with a
      job({ id: 'd', technician_id: 's2', start_time: '09:00', duration_min: 90 }),
      job({ id: 'e', technician_id: 's1', start_time: '09:00', scheduled_on: '2026-12-21' }),
      job({ id: 'f', start_time: '09:00' }),
      job({ id: 'g', technician_id: 's1', start_time: '09:30', status: 'cancelled' }),
      job({ id: 'h', technician_id: 's1' }),
    ];
    const c = findConflicts(list);
    expect(c.get('a')).toEqual(['b']);
    expect(c.get('b').sort()).toEqual(['a', 'c']);
    expect(c.get('c')).toEqual(['b']);
    for (const id of ['d', 'e', 'f', 'g', 'h']) expect(c.has(id), id).toBe(false);
  });

  it('warns about clashes before saving a slot', () => {
    const list = [job({ id: 'a', technician_id: 's1', start_time: '09:00', duration_min: 60 }), job({ id: 'b', technician_id: 's1', start_time: '11:00' })];
    expect(clashesWith(list, { technicianId: 's1', day: '2026-12-20', start: 570, duration: 60 }).map((j) => j.id)).toEqual(['a']);
    expect(clashesWith(list, { technicianId: 's1', day: '2026-12-20', start: 600, duration: 60 })).toEqual([]);
    expect(clashesWith(list, { technicianId: 's1', day: '2026-12-20', start: 540, duration: 180 }).map((j) => j.id)).toEqual(['a', 'b']);
    expect(clashesWith(list, { technicianId: 's1', day: '2026-12-20', start: 540, duration: 60, exceptId: 'a' })).toEqual([]);
    expect(clashesWith(list, { technicianId: null, day: '2026-12-20', start: 540, duration: 60 })).toEqual([]);
    expect(clashesWith(list, { technicianId: 's1', day: '2026-12-20', start: null, duration: 60 })).toEqual([]);
  });

  it('adds up booked time and widens the hours to fit every job', () => {
    const list = [job({ id: 'a', start_time: '06:30', duration_min: 90 }), job({ id: 'b', start_time: '21:15', duration_min: 30 }), job({ id: 'c' })];
    expect(bookedMinutes(list)).toBe(120);
    expect(hoursRange([])).toEqual({ from: 420, to: 1260 });
    expect(hoursRange(list)).toEqual({ from: 360, to: 1320 });
    expect(hoursRange([job({ id: 'z', start_time: '23:00', duration_min: 60 })])).toEqual({ from: 420, to: 1440 });
  });

  it('lists jobs to schedule: no day, or day passed and still open', () => {
    const list = [
      job({ id: 'a', scheduled_on: null, number: 5 }),
      job({ id: 'b', scheduled_on: null, number: 2, status: 'in_progress' }),
      job({ id: 'c', scheduled_on: '2026-12-10' }),
      job({ id: 'd', scheduled_on: '2026-12-01' }),
      job({ id: 'e', scheduled_on: '2026-12-18' }), // today: not overdue
      job({ id: 'f', scheduled_on: '2026-12-01', status: 'completed' }),
      job({ id: 'g', scheduled_on: null, status: 'cancelled' }),
    ];
    const t = trayGroups(list, '2026-12-18');
    expect(t.unscheduled.map((j) => j.id)).toEqual(['b', 'a']);
    expect(t.overdue.map((j) => j.id)).toEqual(['d', 'c']);
  });
});

describe('moving jobs', () => {
  const base = job({ id: 'a', technician_id: 's1', scheduled_on: '2026-12-20', start_time: '09:00:00', duration_min: 90 });

  it('returns only what changes', () => {
    expect(moveChanges(base, { lane: 's1', day: '2026-12-20', start: 540 })).toBeNull();
    expect(moveChanges(base, { lane: 's2', day: '2026-12-20', start: 540 })).toEqual({ technician_id: 's2' });
    expect(moveChanges(base, { lane: UNASSIGNED, day: '2026-12-20', start: 540 })).toEqual({ technician_id: null });
    expect(moveChanges(base, { lane: 's1', day: '2026-12-21', start: 600 })).toEqual({ scheduled_on: '2026-12-21', start_time: '10:00' });
    // Week board: keep the time.
    expect(moveChanges(base, { lane: 's2', day: '2026-12-22' })).toEqual({ technician_id: 's2', scheduled_on: '2026-12-22' });
    // "Any time" row.
    expect(moveChanges(base, { lane: 's1', day: '2026-12-20', start: null })).toEqual({ start_time: null });
    // Back to the "to schedule" list.
    expect(moveChanges(base, { tray: true })).toEqual({ scheduled_on: null, start_time: null });
    expect(moveChanges(job({ id: 'n', scheduled_on: null }), { tray: true })).toBeNull();
  });

  it('never lets a job run past midnight', () => {
    expect(moveChanges(base, { lane: 's1', day: '2026-12-20', start: 1410 })).toEqual({ start_time: '22:30' });
  });

  it('changes the length when resized', () => {
    expect(moveChanges(base, { duration: 120 })).toEqual({ duration_min: 120 });
    expect(moveChanges(base, { duration: 90 })).toBeNull();
  });

  it('shows the move at once and can undo it exactly', () => {
    const changes = { technician_id: 's2', scheduled_on: '2026-12-21', start_time: '10:00' };
    const moved = applyChanges(base, changes);
    expect(moved).toMatchObject({ technician_id: 's2', scheduled_on: '2026-12-21', start_time: '10:00:00', duration_min: 90 });
    expect(undoChanges(base, changes)).toEqual({ technician_id: 's1', scheduled_on: '2026-12-20', start_time: '09:00' });
    const fromNothing = job({ id: 'n', scheduled_on: null });
    expect(undoChanges(fromNothing, { scheduled_on: '2026-12-20', start_time: '08:00', technician_id: 's1' })).toEqual({ scheduled_on: null, start_time: null, technician_id: null });
    expect(undoChanges(base, { duration_min: 30 })).toEqual({ duration_min: 90 });
  });
});

describe('schedule in forms', () => {
  const staff = [{ id: 's1' }];
  it('accepts a full slot and an empty one', () => {
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 570, duration: 90, technicianId: 's1' }, staff)).toEqual({
      value: { scheduled_on: '2026-12-20', start_time: '09:30', duration_min: 90, technician_id: 's1' },
    });
    expect(validateSchedule({ scheduledOn: '', startTime: '', duration: 60, technicianId: '' })).toEqual({
      value: { scheduled_on: null, start_time: null, duration_min: 60, technician_id: null },
    });
  });
  it('drops the time when there is no day', () => {
    expect(validateSchedule({ scheduledOn: '', startTime: 600, duration: 60 }).value.start_time).toBeNull();
  });
  it('refuses bad values', () => {
    expect(validateSchedule({ scheduledOn: '2026-02-30', startTime: '', duration: 60 }).errors.scheduledOn).toBe('errors.invalidDate');
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 601, duration: 60 }).errors.startTime).toBe('dispatch.errors.time');
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 1440, duration: 60 }).errors.startTime).toBe('dispatch.errors.time');
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: '', duration: 10 }).errors.duration).toBe('dispatch.errors.duration');
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 1380, duration: 90 }).errors.duration).toBe('dispatch.errors.afterMidnight');
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 1380, duration: 60 }).errors).toBeUndefined();
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: '', duration: 60, technicianId: 'gone' }, staff).errors.technicianId).toBe('errors.technicianNotFound');
  });
  it('accepts midnight as a start time', () => {
    expect(validateSchedule({ scheduledOn: '2026-12-20', startTime: 0, duration: 60 }).value.start_time).toBe('00:00');
  });
});
