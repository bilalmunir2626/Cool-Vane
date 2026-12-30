// Notifications: which switches a person has, and when to ask "Turn on notifications". Rules only, so they can be tested.

export const ASK_AGAIN = 3 * 24 * 60 * 60 * 1000; // "Not now" is a no for 3 days, like "Add to home screen"
export const MORNING_HOURS = [5, 6, 7, 8, 9, 10, 11];

// The switches of a technician, and of someone who can open Jobs. The names are also in the database (alerts_save).
const OWN_JOBS = ['job_new', 'job_moved', 'job_off', 'soon'];
const ALL_JOBS = ['job_started', 'job_done', 'job_late', 'job_open'];
const MORNING = { jobs: 'day_jobs', leads: 'day_leads', invoices: 'day_invoices', parts: 'day_parts' };

/**
 * { own, all, morning }: the switches this person sees. Someone from the office who also goes to jobs has both lists.
 * access: from lib/access.js. staffId: their place in the staff list.
 */
export function switchesFor(access, staffId) {
  if (access.isTechnician) return { own: OWN_JOBS, all: [], morning: ['day_jobs'] };
  return {
    own: staffId ? OWN_JOBS : [],
    all: access.can('jobs') ? ALL_JOBS : [],
    morning: Object.keys(MORNING).filter((section) => access.can(section)).map((section) => MORNING[section]),
  };
}

export const toggled = (off, key) => (off.includes(key) ? off.filter((k) => k !== key) : [...off, key]);

/**
 * Can this phone or computer show notifications?
 *   ready    yes, ask        on     yes, and it is allowed       blocked   the person said no in the browser's own question
 *   install  iPhone and iPad: only from the home screen           never    this browser can't
 */
export function deviceState({ supported, permission, system, homeScreen }) {
  if (supported) return { granted: 'on', denied: 'blocked' }[permission] ?? 'ready';
  return (system === 'iphone' || system === 'ipad') && !homeScreen ? 'install' : 'never';
}

/**
 * Show the pop-up? record: { at, on } from the last answer on this device, or null.
 * On phones and tablets only. A browser that also asks for the home screen asks that first, and this an hour later.
 */
export function shouldAskAlerts({ record, now, state, device, computer, homeScreen, installAt }) {
  if (computer || device || !(state === 'ready' || state === 'on')) return false;
  if (!homeScreen && (!installAt || now - installAt < 60 * 60 * 1000)) return false;
  return !record || record.on || now - record.at >= ASK_AGAIN;
}
