// A technician's own jobs, sorted into the groups of their first page. Rules only, so they can be tested.
import { sortByTime } from './dispatch.js';

const isOpen = (job) => job.status === 'scheduled' || job.status === 'in_progress';

/** The day a job belongs to: when it was done, or when it is planned. */
export const dayOf = (job) => (job.status === 'completed' ? job.done_on : job.scheduled_on) || null;

/** Days one after the other, and inside a day by start time (jobs for any time come last, like in the calendar). */
function byDay(jobs) {
  const days = [...new Set(jobs.map(dayOf))].sort();
  return days.flatMap((day) => sortByTime(jobs.filter((j) => dayOf(j) === day)));
}

/**
 * late: planned for an earlier day and not finished. today: everything of today, also what is done or cancelled.
 * upcoming: later days. noDate: no day chosen yet. done: finished before today, newest first.
 */
export function groupMyJobs(jobs, today) {
  const open = jobs.filter(isOpen);
  return {
    late: byDay(open.filter((j) => j.scheduled_on && j.scheduled_on < today)),
    today: byDay(jobs.filter((j) => dayOf(j) === today)),
    upcoming: byDay(jobs.filter((j) => j.status !== 'completed' && j.scheduled_on > today)),
    noDate: open.filter((j) => !j.scheduled_on).sort((a, b) => a.number - b.number),
    done: jobs.filter((j) => j.status === 'completed' && j.done_on < today).sort((a, b) => b.done_on.localeCompare(a.done_on) || b.number - a.number),
  };
}

/** Opens the address in the maps app. country: the company's, so a short address is looked for in the right place. */
export function mapsLink(customer, country = '') {
  const place = [customer?.address, customer?.area].filter(Boolean);
  if (place.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([...place, country].filter(Boolean).join(', '))}`;
}
