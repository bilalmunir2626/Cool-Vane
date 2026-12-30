// The team. Technicians are the people you send to jobs: each has a colour on the calendar.
// Office staff who are only on payroll (is_technician is false) never show on the calendar.
import { checkPhone } from './countries.js';
import { normalizeText } from './leads.js';

// The same list the database accepts.
export const STAFF_COLORS = ['blue', 'teal', 'violet', 'amber', 'rose', 'green', 'orange', 'indigo', 'cyan', 'slate'];

/** A technician, on the calendar now or before. */
export function isTechnician(s) {
  return s.is_technician !== false;
}

/** On the calendar now: jobs can be given to them. */
export function takesJobs(s) {
  return s.active && isTechnician(s);
}

/** The colour used least so far, so new technicians are easy to tell apart. */
export function nextColor(staff) {
  const used = new Map(STAFF_COLORS.map((c) => [c, 0]));
  // A colour in use on the calendar counts most; one kept by someone off the calendar only breaks ties.
  for (const s of staff) if (used.has(s.color)) used.set(s.color, used.get(s.color) + (takesJobs(s) ? 10 : 1));
  let best = STAFF_COLORS[0];
  for (const c of STAFF_COLORS) if (used.get(c) < used.get(best)) best = c;
  return best;
}

/** "Ahmed Ali" -> "AA", "Ravi" -> "RA", "محمد" -> "مح". */
export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return [...parts[0]].slice(0, 2).join('').toUpperCase();
  return ([...parts[0]][0] + [...parts[1]][0]).toUpperCase();
}

export function emptyStaffForm(staff = [], phoneCountry = 'KW') {
  return { name: '', phone: '', phoneCountry, color: nextColor(staff) };
}

export function staffToForm(s, fallbackCountry = 'KW') {
  return { name: s.name, phone: s.phone || '', phoneCountry: s.phone_country || fallbackCountry, color: s.color };
}

/** Someone else in the team with the same name (any capitals, extra spaces, Arabic letter forms). */
export function findSameName(staff, name, exceptId = null) {
  const plain = (v) => normalizeText(v).replace(/\s+/g, ' ');
  const n = plain(name);
  if (!n) return null;
  return staff.find((s) => s.id !== exceptId && plain(s.name) === n) || null;
}

/** Returns { errors } or { row } ready for the database. */
export function validateStaff(form, staff = [], exceptId = null) {
  const errors = {};
  const name = form.name.trim().replace(/\s+/g, ' ');
  if (!name) errors.name = 'errors.required';
  else if (name.length > 80) errors.name = 'errors.tooLong';
  else if (findSameName(staff, name, exceptId)) errors.name = 'errors.duplicateName';
  let phone = null;
  let phoneCountry = null;
  if (form.phone.trim()) {
    const checked = checkPhone(form.phoneCountry, form.phone);
    if (!checked.ok) errors.phone = 'errors.invalidPhone';
    else {
      phone = checked.e164;
      phoneCountry = checked.country || form.phoneCountry;
    }
  }
  const color = STAFF_COLORS.includes(form.color) ? form.color : STAFF_COLORS[0];
  if (Object.keys(errors).length) return { errors };
  return { row: { name, phone, phone_country: phoneCountry, color } };
}

/** Active first (in calendar order), then the ones taken off the calendar. */
export function sortStaff(staff) {
  return [...staff].sort((a, b) => Number(b.active) - Number(a.active) || a.position - b.position || a.name.localeCompare(b.name));
}
