import { describe, expect, it } from 'vitest';
import { groupMyJobs } from './myJobs.js';
import { canWork, focusMyJobs, hasVisit, minutesBetween, startQuestion, visitOpen } from './visits.js';

const today = '2026-12-30';
let n = 0;
const job = (o) => ({ id: `j${(n += 1)}`, number: n, status: 'scheduled', scheduled_on: today, start_time: null, done_on: null, visit: null, photos: [], ...o });

describe('the job that matters now', () => {
  it('is the next one of today, by time', () => {
    const [late, first, second] = [job({ start_time: '15:00' }), job({ start_time: '09:00' }), job({ start_time: '11:00' })];
    const f = focusMyJobs([late, first, second], today);
    expect(f.now).toEqual([]);
    expect(f.next).toBe(first);
    expect(f.today).toEqual([second, late]);
  });
  it('is the one they work on, also when it is from another day', () => {
    const a = job({ status: 'in_progress', scheduled_on: '2026-12-28', visit: { started_at: '2026-12-28T10:00:00Z' } });
    const b = job({ status: 'in_progress', visit: { started_at: '2026-12-30T06:00:00Z' } });
    const c = job({ start_time: '09:00' });
    const f = focusMyJobs([a, b, c], today);
    expect(f.now).toEqual([b, a]);
    expect(f.next).toBe(null);
    expect(f.today).toEqual([c]);
    expect(f.late).toEqual([]);
  });
  it('is nothing on a day without work', () => {
    const f = focusMyJobs([job({ scheduled_on: '2026-12-29' }), job({ scheduled_on: '2027-01-02' }), job({ scheduled_on: null }), job({ status: 'completed', done_on: today }), job({ status: 'cancelled' })], today);
    expect([f.now.length, f.next, f.late.length, f.today.length, f.upcoming.length, f.noDate.length]).toEqual([0, null, 1, 2, 1, 1]);
  });
  it('shows every job exactly once, like before', () => {
    const statuses = ['scheduled', 'in_progress', 'completed', 'cancelled'];
    const days = [null, '2026-12-20', '2026-12-29', today, '2026-12-31'];
    const jobs = statuses.flatMap((status) => days.map((d) => job({ status, scheduled_on: d, done_on: status === 'completed' ? (d ?? today) : null })));
    const ids = (g) => [...(g.now ?? []), ...(g.next ? [g.next] : []), ...g.late, ...g.today, ...g.upcoming, ...g.noDate, ...g.done].map((j) => j.id).sort();
    const after = ids(focusMyJobs(jobs, today));
    expect(new Set(after).size).toBe(after.length);
    // A job without a date that is in progress is still there, now on top.
    expect(after).toEqual(ids(groupMyJobs(jobs, today)));
  });
});

describe('starting and finishing', () => {
  it('asks first when the job is for later, or another one is not finished', () => {
    const busy = job({ status: 'in_progress' });
    expect(startQuestion(job({}), [], today)).toBe(null);
    expect(startQuestion(job({ scheduled_on: '2026-12-29' }), [], today)).toBe(null);
    expect(startQuestion(job({ scheduled_on: null }), [], today)).toBe(null);
    expect(startQuestion(job({ scheduled_on: '2026-12-31' }), [busy], today)).toEqual({ why: 'later' });
    expect(startQuestion(job({}), [busy], today)).toEqual({ why: 'busy', other: busy });
    expect(startQuestion(busy, [busy], today)).toBe(null);
  });
  it('counts whole minutes', () => {
    expect(minutesBetween('2026-12-30T06:00:00Z', '2026-12-30T07:23:29Z')).toBe(83);
    expect(minutesBetween('2026-12-30T06:00:00Z', new Date('2026-12-30T05:59:00Z'))).toBe(0);
    expect(minutesBetween(null, '2026-12-30T07:23:29Z')).toBe(null);
    expect(minutesBetween(undefined, new Date())).toBe(null);
  });
  it('can be changed until the end of the day', () => {
    expect(visitOpen(job({ status: 'in_progress' }), today)).toBe(true);
    expect(visitOpen(job({ status: 'completed', done_on: today }), today)).toBe(true);
    expect(visitOpen(job({ status: 'completed', done_on: '2026-12-29' }), today)).toBe(false);
    expect(visitOpen(job({}), today)).toBe(false);
  });
  it('shows the office only what is there', () => {
    expect(hasVisit(null, [])).toBe(false);
    expect(hasVisit({ started_at: null, finished_at: null, note: null, signed_by: null, signature: null }, [])).toBe(false);
    expect(hasVisit(null, [{ id: 1 }])).toBe(true);
    expect(hasVisit({ note: 'x' }, [])).toBe(true);
  });
  it('waits for the database', () => {
    expect(canWork(job({}))).toBe(true);
    expect(canWork({ id: 'x' })).toBe(false);
  });
});
