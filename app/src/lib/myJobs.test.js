import { describe, expect, it } from 'vitest';
import { dayOf, groupMyJobs, mapsLink } from './myJobs.js';

const TODAY = '2026-12-25';
let n = 0;
const job = (over = {}) => {
  n += 1;
  return { id: `j${n}`, number: n, status: 'scheduled', scheduled_on: TODAY, start_time: null, duration_min: 60, done_on: null, ...over };
};
const ids = (list) => list.map((j) => j.id);

describe('groupMyJobs', () => {
  it('puts every job in exactly one group', () => {
    const jobs = [
      job({ scheduled_on: '2026-12-20' }), // late
      job({ scheduled_on: '2026-12-24', status: 'in_progress' }), // late
      job({}), // today
      job({ status: 'cancelled' }), // cancelled for today: the technician must see that
      job({ status: 'completed', done_on: TODAY, scheduled_on: '2026-12-23' }), // done today
      job({ scheduled_on: '2026-12-26' }), // tomorrow
      job({ scheduled_on: '2027-01-03', status: 'cancelled' }),
      job({ scheduled_on: null }),
      job({ status: 'completed', done_on: '2026-12-24', scheduled_on: '2026-12-26' }), // done before its day
    ];
    const g = groupMyJobs(jobs, TODAY);
    expect(Object.values(g).flat().length).toBe(jobs.length);
    expect(ids(g.late)).toEqual([jobs[0].id, jobs[1].id]);
    expect(ids(g.today).sort()).toEqual([jobs[2].id, jobs[3].id, jobs[4].id].sort());
    expect(ids(g.upcoming)).toEqual([jobs[5].id, jobs[6].id]);
    expect(ids(g.noDate)).toEqual([jobs[7].id]);
    expect(ids(g.done)).toEqual([jobs[8].id]);
  });

  it('sorts a day by start time, the coming days by date and the finished ones newest first', () => {
    const late = job({ start_time: '16:00:00' });
    const early = job({ start_time: '08:30:00' });
    expect(ids(groupMyJobs([late, early], TODAY).today)).toEqual([early.id, late.id]);

    const sunday = job({ scheduled_on: '2026-12-27', start_time: '08:00:00' });
    const saturday = job({ scheduled_on: '2026-12-26', start_time: '15:00:00' });
    expect(ids(groupMyJobs([sunday, saturday], TODAY).upcoming)).toEqual([saturday.id, sunday.id]);

    const older = job({ status: 'completed', done_on: '2026-12-01' });
    const newer = job({ status: 'completed', done_on: '2026-12-22' });
    const same = job({ status: 'completed', done_on: '2026-12-22' });
    expect(ids(groupMyJobs([older, newer, same], TODAY).done)).toEqual([same.id, newer.id, older.id]);
  });

  it('works without any job', () => {
    expect(groupMyJobs([], TODAY)).toEqual({ late: [], today: [], upcoming: [], noDate: [], done: [] });
    expect(dayOf(job({ scheduled_on: null }))).toBeNull();
  });
});

describe('mapsLink', () => {
  it('looks for the address in the right country', () => {
    expect(mapsLink({ address: 'Block 5, House 7', area: 'Salmiya' }, 'Kuwait')).toBe('https://www.google.com/maps/search/?api=1&query=Block%205%2C%20House%207%2C%20Salmiya%2C%20Kuwait');
    expect(mapsLink({ area: 'السالمية' }, 'الكويت')).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('السالمية, الكويت')}`);
  });
  it('gives nothing without an address', () => {
    expect(mapsLink({ name: 'Ahmed' }, 'Kuwait')).toBeNull();
    expect(mapsLink(null, 'Kuwait')).toBeNull();
  });
});
