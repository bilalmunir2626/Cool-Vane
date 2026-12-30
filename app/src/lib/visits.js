// What a technician does with a job: start, finish, a note, photos and the customer's signature. Rules only, so they can be tested.
import { sortByTime } from './dispatch.js';
import { groupMyJobs } from './myJobs.js';

export const MAX_NOTE = 2000; // the same limits as in the database
export const MAX_SIGNER = 80;
export const MAX_PHOTOS = 12;

/**
 * The first page of a technician, with the job that matters now on top.
 * now: what they are working on (the one started last comes first). next: the first job of today that isn't started,
 * only when they are not working on one. All other jobs are in the groups of groupMyJobs.
 */
export function focusMyJobs(jobs, today) {
  const startedAt = (job) => job.visit?.started_at || '';
  const now = jobs.filter((j) => j.status === 'in_progress').sort((a, b) => startedAt(b).localeCompare(startedAt(a)) || b.number - a.number);
  const waiting = sortByTime(jobs.filter((j) => j.status === 'scheduled' && j.scheduled_on === today));
  const next = now.length === 0 ? (waiting[0] ?? null) : null;
  const rest = jobs.filter((j) => j.status !== 'in_progress' && j !== next);
  return { now, next, ...groupMyJobs(rest, today) };
}

/** Is it worth asking before "Start job"? later: it is planned for a later day. busy: they still work on another one. */
export function startQuestion(job, jobs, today) {
  if (job.scheduled_on && job.scheduled_on > today) return { why: 'later' };
  const busy = jobs.find((j) => j.status === 'in_progress' && j.id !== job.id);
  return busy ? { why: 'busy', other: busy } : null;
}

/** Whole minutes between two moments: 0 or more, or null when one of them is missing. */
export function minutesBetween(from, to) {
  const ms = new Date(to) - new Date(from);
  return from && to && Number.isFinite(ms) ? Math.max(0, Math.round(ms / 60_000)) : null;
}

/** Can the technician still add photos and change the note? While they work, and on the day it was finished. */
export const visitOpen = (job, today) => job.status === 'in_progress' || (job.status === 'completed' && job.done_on >= today);

/** Did a technician write anything about this job? Then the office sees "From the technician". */
export const hasVisit = (visit, photos) => Boolean(photos?.length || (visit && (visit.started_at || visit.finished_at || visit.note || visit.signed_by || visit.signature)));

/** Does the database know start, finish and photos already (SQL file 15)? Before that the page only shows the jobs. */
export const canWork = (job) => Array.isArray(job.photos);
