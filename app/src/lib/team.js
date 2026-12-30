// The team: the people who can sign in, and the invitations that are waiting for someone.
// Rules only, no screens, so they can be tested. The database (supabase/14_team.sql) checks everything again.
import { STANDARD_SECTIONS, sameSections, sectionsToSave } from './access.js';
import { checkPhone } from './countries.js';
import { normalizeText } from './leads.js';
import { findSameName, isTechnician } from './staff.js';

/** The roles in the order they are offered. Only the owner can make someone an admin. */
export const ROLES = ['office', 'technician', 'admin'];
export const ROLE_TONE = { owner: 'blue', admin: 'sky', office: 'neutral', technician: 'green' };

/** Ready-made sets of switches for office staff. */
export const PRESETS = {
  normal: STANDARD_SECTIONS,
  sales: ['leads', 'customers'],
  accounts: ['customers', 'invoices', 'expenses', 'payroll', 'reports'],
};
export const presetOf = (sections) => Object.keys(PRESETS).find((key) => sameSections(PRESETS[key], sections)) || null;

export const MAX_NAME = 80;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72; // the most Supabase accepts

/** May the signed-in person change this one? Nobody manages the owner, and only the owner manages admins. */
export function canManage(myRole, role) {
  if (role === 'admin') return myRole === 'owner';
  return role !== 'owner' && (myRole === 'owner' || myRole === 'admin');
}

// Phones and copied text can bring invisible direction marks along. They would make a good address wrong.
const HIDDEN = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const tidyEmail = (value) => String(value || '').replace(HIDDEN, '').trim().toLowerCase();

// The same rule as Supabase and web browsers.
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
export const isEmail = (value) => value.length <= 254 && EMAIL.test(value);

export function emptyTeamForm({ phoneCountry = 'KW', lang = 'en' } = {}) {
  return { staffId: '', isNew: false, name: '', email: '', phone: '', phoneCountry, role: 'office', sections: STANDARD_SECTIONS, hidePhones: false, lang };
}

/** Someone picked from the staff list: what is known about them is filled in. */
export function pickStaff(form, staff) {
  return {
    ...form,
    staffId: staff.id,
    isNew: false,
    name: staff.name,
    phone: staff.phone || '',
    phoneCountry: staff.phone_country || form.phoneCountry,
    role: isTechnician(staff) ? 'technician' : 'office',
  };
}

/** A person in the team, or an invitation, turned into form values. */
export function toTeamForm(person, { phoneCountry = 'KW', lang = 'en' } = {}) {
  const phone = person.phone || '';
  return {
    staffId: person.staff_id || '',
    isNew: !person.staff_id,
    name: person.name || '',
    email: person.email || '',
    phone,
    phoneCountry: (phone && checkPhone(phoneCountry, phone).country) || phoneCountry,
    role: person.role,
    sections: person.sections || STANDARD_SECTIONS,
    hidePhones: Boolean(person.hide_phones),
    lang: person.lang || lang,
  };
}

/**
 * Checks the form. Returns { errors } or { person } the way the database wants it.
 * needs: what this way of sending can't do without, 'email' or nothing.
 */
export function validateTeamForm(form, { needs = null } = {}) {
  const errors = {};
  const name = form.name.trim().replace(/\s+/g, ' ');
  if (!name) errors.name = form.isNew || form.staffId ? 'errors.required' : 'team.errors.who';
  else if (name.length > MAX_NAME) errors.name = 'errors.tooLong';

  const email = tidyEmail(form.email);
  if (email && !isEmail(email)) errors.email = 'errors.invalidEmail';
  else if (!email && needs === 'email') errors.email = 'team.errors.emailNeeded';

  let phone = null;
  let phoneCountry = null;
  if (form.phone.trim()) {
    const checked = checkPhone(form.phoneCountry, form.phone);
    if (!checked.ok) errors.phone = 'errors.invalidPhone';
    else {
      phone = checked.e164;
      phoneCountry = checked.country;
    }
  }
  if (form.role === 'office' && form.sections.length === 0) errors.sections = 'team.errors.sections';
  if (Object.keys(errors).length) return { errors };
  return {
    person: {
      name,
      email: email || null,
      phone,
      phone_country: phoneCountry,
      role: form.role,
      sections: form.role === 'office' ? sectionsToSave(form.sections) : null,
      hide_phones: form.role === 'technician' && form.hidePhones,
      staff_id: form.staffId || null,
      lang: form.lang === 'ar' ? 'ar' : 'en',
    },
  };
}

/** Which boxes changed compared to the person as they are now? Only those are saved. */
export function changedAccess(before, person) {
  const old = validateTeamForm(toTeamForm(before)).person || {};
  const changes = {};
  for (const key of ['name', 'phone', 'role', 'sections', 'hide_phones', 'staff_id']) {
    if (JSON.stringify(old[key] ?? null) !== JSON.stringify(person[key] ?? null)) changes[key] = person[key];
  }
  // A technician whose name was removed from the calendar list gets one again.
  if (person.role === 'technician' && !person.staff_id) changes.staff_id = null;
  return changes;
}

/** Staff who can still get a login: not in the team yet, and nobody is waiting with an invitation. */
export function freeStaff(staff, { members = [], invites = [] }, exceptStaffId = null) {
  const taken = new Set([...members.filter((m) => !m.turned_off_at), ...invites.filter((i) => i.kind === 'invite')].map((p) => p.staff_id).filter(Boolean));
  if (exceptStaffId) taken.delete(exceptStaffId);
  return staff.filter((s) => !taken.has(s.id));
}

/** The typed name is someone from the staff list: ask if it is the same person, so nobody is in it twice. */
export function sameStaff(form, free) {
  return form.isNew && !form.staffId && form.name.trim() ? findSameName(free, form.name) : null;
}

/** People in the order of the page: you first, then the owner, admins, office staff and technicians, by name. */
const ORDER = { owner: 0, admin: 1, office: 2, technician: 3 };
export function sortMembers(members, userId, lang = 'en') {
  return [...members].sort(
    (a, b) => Number(b.user_id === userId) - Number(a.user_id === userId) || ORDER[a.role] - ORDER[b.role] || String(a.name || a.email).localeCompare(String(b.name || b.email), lang),
  );
}

export function matchesMember(person, query) {
  const q = normalizeText(query);
  if (!q) return true;
  const digits = q.replace(/[^\d]/g, '');
  return normalizeText(`${person.name || ''} ${person.email || ''}`).includes(q) || (digits.length >= 3 && String(person.phone || '').includes(digits));
}

export const inviteLink = (origin, token) => `${origin}/join/${token}`;
