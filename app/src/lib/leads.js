// Leads: the lists of choices and the rules, kept apart from the screens so they can be tested.
import { checkPhone } from './countries.js';
import { toDecimalString, toMinor } from './money.js';
import { companyMonth } from './months.js';
import { addDays, dayRange, todayKey } from './time.js';

/** Pipeline order. Won and Lost close a lead. */
export const STAGES = ['new', 'contacted', 'quote_sent', 'won', 'lost'];
export const OPEN_STAGES = ['new', 'contacted', 'quote_sent'];
export const CLOSED_STAGES = ['won', 'lost'];
export const STAGE_TONE = { new: 'sky', contacted: 'blue', quote_sent: 'amber', won: 'green', lost: 'neutral' };

/** Where the enquiry came from. Same list later used for "cost per won job by source". */
export const SOURCES = ['whatsapp', 'call', 'instagram', 'snapchat', 'tiktok', 'google', 'website', 'referral', 'walk_in', 'other'];
export const SERVICES = ['installation', 'repair', 'maintenance', 'cleaning', 'amc', 'other'];
export const LOST_REASONS = ['price', 'no_reply', 'competitor', 'not_needed', 'other'];

/** Quick follow-up choices, in days from today. */
export const FOLLOW_UP_PRESETS = [
  { key: 'today', days: 0 },
  { key: 'tomorrow', days: 1 },
  { key: 'in3days', days: 3 },
  { key: 'nextWeek', days: 7 },
];

export const isOpen = (lead) => OPEN_STAGES.includes(lead.stage);

/** An empty form for "Add lead". */
export function emptyLeadForm(phoneCountry = 'KW') {
  return {
    name: '',
    phone: '',
    phoneCountry,
    source: 'whatsapp',
    service: '',
    area: '',
    followUpOn: '',
    value: '',
    notes: '',
  };
}

/** A saved lead turned into form values for "Edit lead". */
export function leadToForm(lead, currency, fallbackCountry = 'KW') {
  const minor = lead.estimated_value === null || lead.estimated_value === undefined ? null : toMinor(lead.estimated_value, currency);
  return {
    name: lead.name || '',
    phone: lead.phone || '',
    phoneCountry: lead.phone_country || fallbackCountry,
    source: lead.source || 'whatsapp',
    service: lead.service || '',
    area: lead.area || '',
    followUpOn: lead.follow_up_on || '',
    value: minor === null ? '' : toDecimalString(minor, currency),
    notes: lead.notes || '',
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Check the form and build the row to save.
 * Returns { errors } (translation keys by field) or { row }.
 */
/** custom: the company's own sources and services (from Settings), so they are accepted too. */
export function validateLead(form, currency, custom = []) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'errors.required';
  else if (name.length > 120) errors.name = 'errors.tooLong';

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

  const own = (kind, v) => custom.some((o) => o.kind === kind && o.id === v);
  if (!SOURCES.includes(form.source) && !own('lead_source', form.source)) errors.source = 'errors.required';
  if (form.service && !SERVICES.includes(form.service) && !own('service', form.service)) errors.service = 'errors.required';
  if (form.followUpOn && !DATE_RE.test(form.followUpOn)) errors.followUpOn = 'errors.invalidDate';

  let value = null;
  if (String(form.value).trim()) {
    const minor = toMinor(form.value, currency);
    if (minor === null || minor < 0) errors.value = 'errors.invalidAmount';
    else if (minor > toMinor('99999999999', currency)) errors.value = 'errors.invalidAmount';
    else value = toDecimalString(minor, currency);
  }

  if (form.notes.length > 2000) errors.notes = 'errors.tooLong';
  if (form.area.trim().length > 120) errors.area = 'errors.tooLong';

  if (Object.keys(errors).length) return { errors };
  return {
    row: {
      name,
      phone,
      phone_country: phoneCountry,
      source: form.source,
      service: form.service || null,
      area: form.area.trim() || null,
      follow_up_on: form.followUpOn || null,
      estimated_value: value,
      notes: form.notes.trim() || null,
    },
  };
}

/** Estimated value in minor units (0 when empty). */
export function leadValue(lead, currency) {
  if (lead.estimated_value === null || lead.estimated_value === undefined || lead.estimated_value === '') return 0;
  return toMinor(lead.estimated_value, currency) ?? 0;
}

/** 'overdue' | 'today' | 'upcoming' | null. Only open leads need a follow-up. */
export function followUpState(lead, today) {
  if (!lead.follow_up_on || !isOpen(lead)) return null;
  if (lead.follow_up_on < today) return 'overdue';
  if (lead.follow_up_on === today) return 'today';
  return 'upcoming';
}

/** The follow-up date for a quick choice ("tomorrow" = today + 1 in the company's time zone). */
export function presetDate(days, timeZone, now = new Date()) {
  return addDays(todayKey(timeZone, now), days);
}

/** Digits only, so "+965 5001 2345" and "+96550012345" match. */
const digits = (s) => String(s || '').replace(/\D/g, '');

/** Lower-case and without Arabic diacritics/alef forms, so "أحمد" finds "احمد". */
export function normalizeText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Search by name, phone (any format, local or with country code) or area. */
export function matchesSearch(lead, query) {
  const q = normalizeText(query);
  if (!q) return true;
  if (normalizeText(lead.name).includes(q) || normalizeText(lead.area).includes(q)) return true;
  // Local numbers are often typed with a leading 0 (e.g. 0300… in Pakistan), which the saved +92300… does not have.
  const qd = digits(query.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))).replace(/^0+/, '');
  return qd.length >= 3 && digits(lead.phone).includes(qd);
}

/**
 * Filters used by the stage tabs.
 * 'open' = everything still in progress, 'due' = follow-ups for today or late.
 */
export function filterLeads(leads, { tab = 'open', source = '', query = '', today }) {
  return leads.filter((lead) => {
    if (tab === 'open' && !isOpen(lead)) return false;
    if (tab === 'due') {
      const state = followUpState(lead, today);
      if (state !== 'today' && state !== 'overdue') return false;
    }
    if (STAGES.includes(tab) && lead.stage !== tab) return false;
    if (source && lead.source !== source) return false;
    return matchesSearch(lead, query);
  });
}

const time = (iso) => (iso ? new Date(iso).getTime() : 0);

/** Most urgent first for follow-ups; newest first everywhere else. */
export function sortLeads(leads, tab) {
  const list = [...leads];
  const newest = (a, b) => time(b.created_at) - time(a.created_at);
  if (tab === 'due') return list.sort((a, b) => a.follow_up_on.localeCompare(b.follow_up_on) || newest(a, b));
  if (tab === 'won' || tab === 'lost') return list.sort((a, b) => time(b.closed_at) - time(a.closed_at) || newest(a, b));
  return list.sort(newest);
}

/** Numbers for the tabs and the summary at the top of the page. monthStart: the day the company's month starts. */
export function leadStats(leads, { currency, timeZone, monthStart = 1, now = new Date() }) {
  const { first, last, today } = companyMonth(timeZone, monthStart, now);
  const { start, end } = dayRange(first, last, timeZone);
  const inMonth = (iso) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= start.getTime() && t < end.getTime();
  };
  const stats = {
    count: Object.fromEntries(STAGES.map((s) => [s, 0])),
    open: 0,
    openValue: 0,
    due: 0,
    overdue: 0,
    wonThisMonth: 0,
    wonValueThisMonth: 0,
    lostThisMonth: 0,
    newThisMonth: 0,
  };
  for (const lead of leads) {
    stats.count[lead.stage] += 1;
    if (isOpen(lead)) {
      stats.open += 1;
      stats.openValue += leadValue(lead, currency);
    }
    const state = followUpState(lead, today);
    if (state === 'today' || state === 'overdue') stats.due += 1;
    if (state === 'overdue') stats.overdue += 1;
    if (inMonth(lead.created_at)) stats.newThisMonth += 1;
    if (lead.stage === 'won' && inMonth(lead.closed_at)) {
      stats.wonThisMonth += 1;
      stats.wonValueThisMonth += leadValue(lead, currency);
    }
    if (lead.stage === 'lost' && inMonth(lead.closed_at)) stats.lostThisMonth += 1;
  }
  // Share of leads closed this month that were won (null when none closed yet).
  const closed = stats.wonThisMonth + stats.lostThisMonth;
  stats.winRate = closed ? Math.round((stats.wonThisMonth / closed) * 100) : null;
  return stats;
}

/** Another lead with the same phone number (to avoid adding the same person twice). */
export function findDuplicate(leads, phoneE164, exceptId = null) {
  if (!phoneE164) return null;
  return leads.find((l) => l.id !== exceptId && l.phone === phoneE164) || null;
}

/** WhatsApp chat link for a saved number: https://wa.me/96550012345 */
export function whatsappLink(phoneE164) {
  const d = digits(phoneE164);
  return d ? `https://wa.me/${d}` : null;
}

/** What a stage change does to the lead in the list right away (the database does the same). */
export function applyStageChange(lead, stage, lostReason = null, now = new Date()) {
  if (lead.stage === stage) return { ...lead, lost_reason: stage === 'lost' ? lostReason ?? lead.lost_reason : null };
  const iso = now.toISOString();
  return {
    ...lead,
    stage,
    lost_reason: stage === 'lost' ? lostReason : null,
    stage_changed_at: iso,
    closed_at: CLOSED_STAGES.includes(stage) ? iso : null,
  };
}
