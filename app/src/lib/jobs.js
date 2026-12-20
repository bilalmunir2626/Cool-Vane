// Jobs: statuses, money (charge, parts, profit) and the numbers for each month.
// All money is in whole minor units (fils, halalas, cents) so totals never drift.
import { checkPhone } from './countries.js';
import { toDecimalString, toMinor } from './money.js';
import { SERVICES, SOURCES, normalizeText } from './leads.js';
import { addDays, monthRange, todayKey } from './time.js';
import { DEFAULT_DURATION, parseTime, validateSchedule } from './dispatch.js';

export const JOB_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'];
export const ACTIVE_STATUSES = ['scheduled', 'in_progress'];
export const STATUS_TONE = { scheduled: 'sky', in_progress: 'amber', completed: 'green', cancelled: 'neutral' };

/** J-0001 style number shown to people. */
export function jobNumber(n) {
  return `J-${String(n).padStart(4, '0')}`;
}

const toLatinDigits = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[\s,]/g, '')
    .trim();

/**
 * Quantity in hundredths (2.5 -> 250). Up to 2 decimals, more than 0.
 * Returns null when it is not a valid quantity.
 */
export function toHundredths(value) {
  const s = toLatinDigits(value);
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const n = Number(m[1] || '0') * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(n) || n <= 0 || n > 99999999) return null;
  return n;
}

/** "250" hundredths back to "2.5" for showing and saving. */
export function hundredthsToString(h) {
  const whole = Math.floor(h / 100);
  const frac = h % 100;
  if (!frac) return String(whole);
  return `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}

/**
 * One part line: quantity x unit cost, rounded half away from zero to the currency
 * (the database rounds the same way, so both always agree).
 */
export function lineTotal(hundredths, unitMinor) {
  const exact = BigInt(hundredths) * BigInt(unitMinor);
  const whole = exact / 100n;
  const rest = exact % 100n;
  return Number(rest >= 50n ? whole + 1n : whole);
}

/** Profit and margin for a charge and parts cost (both minor units). */
export function profitOf(chargeMinor, partsMinor) {
  const profit = chargeMinor - partsMinor;
  const margin = chargeMinor > 0 ? Math.round((profit / chargeMinor) * 1000) / 10 : null;
  return { profit, margin };
}

/** Charge, parts cost and profit of a saved job, in minor units. */
export function jobMoney(job, currency) {
  const charge = toMinor(job.charge ?? 0, currency) ?? 0;
  const parts = toMinor(job.parts_cost ?? 0, currency) ?? 0;
  return { charge, parts, ...profitOf(charge, parts) };
}

export const emptyPart = () => ({ key: Math.random().toString(36).slice(2), name: '', quantity: '1', unitCost: '' });

/**
 * schedule (optional): { scheduledOn, startTime, technicianId, duration } from the dispatch calendar.
 * startTime is minutes after midnight (570 = 9:30) or '' for "any time".
 */
export function emptyJobForm(today, schedule = {}) {
  return {
    source: '',
    service: '',
    description: '',
    status: 'scheduled',
    scheduledOn: today,
    technicianId: '',
    startTime: '',
    duration: DEFAULT_DURATION,
    ...schedule,
    doneOn: '',
    charge: '',
    notes: '',
    parts: [],
  };
}

/** A saved job (with its parts) as form values. */
export function jobToForm(job, parts, currency) {
  const money = (v) => (v === null || v === undefined ? '' : toDecimalString(toMinor(v, currency) ?? 0, currency));
  return {
    source: job.source || '',
    service: job.service || '',
    description: job.description || '',
    status: job.status,
    scheduledOn: job.scheduled_on || '',
    technicianId: job.technician_id || '',
    startTime: parseTime(job.start_time) ?? '',
    duration: job.duration_min || DEFAULT_DURATION,
    doneOn: job.done_on || '',
    charge: Number(job.charge) === 0 ? '' : money(job.charge),
    notes: job.notes || '',
    parts: parts.map((p) => ({
      key: p.id,
      name: p.name,
      quantity: hundredthsToString(toHundredths(String(p.quantity)) ?? 100),
      unitCost: money(p.unit_cost),
    })),
  };
}

/** Totals while typing (empty or invalid lines count as 0). */
export function formTotals(form, currency) {
  let parts = 0;
  const lines = form.parts.map((p) => {
    const h = toHundredths(p.quantity);
    const unit = String(p.unitCost).trim() ? toMinor(p.unitCost, currency) : 0;
    const total = h && unit !== null && unit >= 0 ? lineTotal(h, unit) : 0;
    parts += total;
    return total;
  });
  const chargeRaw = String(form.charge).trim() ? toMinor(form.charge, currency) : 0;
  const charge = chargeRaw !== null && chargeRaw >= 0 ? chargeRaw : 0;
  return { charge, parts, lines, ...profitOf(charge, parts) };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX = (currency) => toMinor('99999999999', currency);

/**
 * Check the job form. Returns { errors, partErrors } or { job, parts } ready for save_job.
 * staff: the technicians list (to check the chosen one still exists).
 */
export function validateJob(form, currency, custom = [], staff = []) {
  const errors = {};
  const partErrors = {};
  const own = (kind, v) => custom.some((o) => o.kind === kind && o.id === v);
  // Where the work came from: needed so reports by source include customers who never were a lead.
  if (!SOURCES.includes(form.source) && !own('lead_source', form.source)) errors.source = 'errors.required';
  if (form.service && !SERVICES.includes(form.service) && !own('service', form.service)) errors.service = 'errors.required';
  if (!JOB_STATUSES.includes(form.status)) errors.status = 'errors.required';
  if (form.scheduledOn && !DATE_RE.test(form.scheduledOn)) errors.scheduledOn = 'errors.invalidDate';
  // Day, technician, start time and length (the dispatch calendar).
  const schedule = validateSchedule(
    { scheduledOn: form.scheduledOn, startTime: form.startTime ?? '', duration: form.duration ?? DEFAULT_DURATION, technicianId: form.technicianId },
    staff,
  );
  if (schedule.errors) Object.assign(errors, schedule.errors);
  if (form.status === 'completed' && form.doneOn && !DATE_RE.test(form.doneOn)) errors.doneOn = 'errors.invalidDate';
  if (form.description.length > 2000) errors.description = 'errors.tooLong';
  if (form.notes.length > 2000) errors.notes = 'errors.tooLong';

  let charge = 0;
  if (String(form.charge).trim()) {
    const c = toMinor(form.charge, currency);
    if (c === null || c < 0 || c > MAX(currency)) errors.charge = 'errors.invalidAmount';
    else charge = c;
  }

  const parts = [];
  form.parts.forEach((p, i) => {
    const blank = !p.name.trim() && !String(p.unitCost).trim() && (!String(p.quantity).trim() || toHundredths(p.quantity) === 100);
    if (blank) return; // an untouched empty line is simply skipped
    const e = {};
    const name = p.name.trim();
    if (!name) e.name = 'errors.required';
    else if (name.length > 120) e.name = 'errors.tooLong';
    const h = toHundredths(p.quantity);
    if (h === null) e.quantity = 'errors.invalidQuantity';
    let unit = 0;
    if (String(p.unitCost).trim()) {
      const u = toMinor(p.unitCost, currency);
      if (u === null || u < 0 || u > MAX(currency)) e.unitCost = 'errors.invalidAmount';
      else unit = u;
    }
    if (Object.keys(e).length) partErrors[p.key] = e;
    else parts.push({ name, quantity: hundredthsToString(h), unit_cost: toDecimalString(unit, currency) });
  });

  if (Object.keys(errors).length || Object.keys(partErrors).length) return { errors, partErrors };
  return {
    job: {
      source: form.source,
      service: form.service || null,
      description: form.description.trim() || null,
      status: form.status,
      scheduled_on: form.scheduledOn || null,
      done_on: form.status === 'completed' ? form.doneOn || null : null,
      charge: toDecimalString(charge, currency),
      notes: form.notes.trim() || null,
      technician_id: schedule.value.technician_id,
      start_time: schedule.value.start_time,
      duration_min: schedule.value.duration_min,
    },
    parts,
  };
}

// ---------- Customers ----------

export function emptyCustomerForm(phoneCountry = 'KW') {
  return { name: '', phone: '', phoneCountry, area: '', address: '', notes: '' };
}

export function customerToForm(c, fallbackCountry = 'KW') {
  return {
    name: c.name || '',
    phone: c.phone || '',
    phoneCountry: c.phone_country || fallbackCountry,
    area: c.area || '',
    address: c.address || '',
    notes: c.notes || '',
  };
}

/** Returns { errors } or { row }. */
export function validateCustomer(form) {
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
  if (form.area.trim().length > 120) errors.area = 'errors.tooLong';
  if (form.address.trim().length > 500) errors.address = 'errors.tooLong';
  if (form.notes.length > 2000) errors.notes = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };
  return {
    row: {
      name,
      phone,
      phone_country: phoneCountry,
      area: form.area.trim() || null,
      address: form.address.trim() || null,
      notes: form.notes.trim() || null,
    },
  };
}

const digits = (s) => String(s || '').replace(/\D/g, '');

/** Search customers by name, phone or area. */
export function matchesCustomer(c, query) {
  const q = normalizeText(query);
  if (!q) return true;
  if (normalizeText(c.name).includes(q) || normalizeText(c.area).includes(q)) return true;
  const qd = digits(toLatinDigits(query)).replace(/^0+/, '');
  return qd.length >= 3 && digits(c.phone).includes(qd);
}

/** Search jobs by number (J-0012 or 12), customer name, phone or area. */
export function matchesJob(job, query) {
  const raw = String(query || '').trim();
  if (!raw) return true;
  const num = /^j?-?0*(\d+)$/i.exec(toLatinDigits(raw));
  if (num && Number(num[1]) === job.number) return true;
  return job.customer ? matchesCustomer(job.customer, raw) : false;
}

/**
 * Tabs: 'active' (scheduled + in progress), 'today', 'completed', 'cancelled', 'all'.
 */
export function filterJobs(jobs, { tab = 'active', query = '', today }) {
  return jobs.filter((j) => {
    if (tab === 'active' && !ACTIVE_STATUSES.includes(j.status)) return false;
    if (tab === 'today' && !(ACTIVE_STATUSES.includes(j.status) && j.scheduled_on && j.scheduled_on <= today)) return false;
    if ((tab === 'completed' || tab === 'cancelled') && j.status !== tab) return false;
    return matchesJob(j, query);
  });
}

/** Active jobs: soonest first (no date last). Done jobs: latest first. */
export function sortJobs(jobs, tab) {
  const list = [...jobs];
  if (tab === 'active' || tab === 'today') {
    return list.sort((a, b) => {
      const da = a.scheduled_on || '9999-12-31';
      const db = b.scheduled_on || '9999-12-31';
      return da.localeCompare(db) || a.number - b.number;
    });
  }
  return list.sort((a, b) => (b.done_on || b.scheduled_on || '').localeCompare(a.done_on || a.scheduled_on || '') || b.number - a.number);
}

/** The company's month as "YYYY-MM-DD" first and last day. */
export function monthDays(timeZone, now = new Date()) {
  const today = todayKey(timeZone, now);
  const month = today.slice(0, 7);
  const { end } = monthRange(month, timeZone);
  const next = todayKey(timeZone, end);
  return { first: `${month}-01`, last: addDays(next, -1), today };
}

/**
 * A job that is Done, or was ever Done, is money in past reports, so it is kept as a record:
 * it can be changed to Cancelled but never deleted. The database enforces the same rule.
 */
export function jobCanBeDeleted(job) {
  return Boolean(job) && job.status !== 'completed' && !job.was_done;
}

/** The job as it looks right after a status change (before the database answers). */
export function withStatus(job, status, today) {
  return {
    ...job,
    status,
    done_on: status === 'completed' ? job.done_on || today : null,
    was_done: Boolean(job.was_done) || job.status === 'completed' || status === 'completed',
  };
}

/** Numbers for the top of the Jobs page and the dashboard. Money counts completed jobs by their done day. */
export function jobStats(jobs, { currency, timeZone, now = new Date() }) {
  const { first, last, today } = monthDays(timeZone, now);
  const s = {
    count: Object.fromEntries(JOB_STATUSES.map((st) => [st, 0])),
    active: 0,
    today: 0,
    late: 0,
    completedThisMonth: 0,
    revenue: 0,
    parts: 0,
    profit: 0,
    margin: null,
  };
  for (const j of jobs) {
    s.count[j.status] += 1;
    if (ACTIVE_STATUSES.includes(j.status)) {
      s.active += 1;
      if (j.scheduled_on && j.scheduled_on <= today) s.today += 1;
      if (j.scheduled_on && j.scheduled_on < today) s.late += 1;
    }
    if (j.status === 'completed' && j.done_on && j.done_on >= first && j.done_on <= last) {
      const m = jobMoney(j, currency);
      s.completedThisMonth += 1;
      s.revenue += m.charge;
      s.parts += m.parts;
    }
  }
  const p = profitOf(s.revenue, s.parts);
  s.profit = p.profit;
  s.margin = p.margin;
  return s;
}

/** Totals for one customer: jobs, money from completed jobs, last visit. */
export function customerSummary(jobs, currency) {
  let spent = 0;
  let last = null;
  for (const j of jobs) {
    if (j.status !== 'completed') continue;
    spent += jobMoney(j, currency).charge;
    if (j.done_on && (!last || j.done_on > last)) last = j.done_on;
  }
  return { jobs: jobs.length, spent, lastVisit: last };
}

/** Totals for every customer at once: Map customer id -> { jobs, spent, lastVisit, open }. */
export function customerTotals(jobs, currency) {
  const map = new Map();
  for (const j of jobs) {
    const s = map.get(j.customer_id) || { jobs: 0, spent: 0, lastVisit: null, open: 0 };
    s.jobs += 1;
    if (ACTIVE_STATUSES.includes(j.status)) s.open += 1;
    if (j.status === 'completed') {
      s.spent += jobMoney(j, currency).charge;
      if (j.done_on && (!s.lastVisit || j.done_on > s.lastVisit)) s.lastVisit = j.done_on;
    }
    map.set(j.customer_id, s);
  }
  return map;
}

/** Another customer already saved with this phone number (to warn about doubles). */
export function findCustomerByPhone(customers, phoneE164, exceptId = null) {
  if (!phoneE164) return null;
  return customers.find((c) => c.phone === phoneE164 && c.id !== exceptId) || null;
}

/** New-customer form values taken from a lead. */
export function customerFormFromLead(lead, fallbackCountry = 'KW') {
  return {
    ...emptyCustomerForm(lead.phone_country || fallbackCountry),
    name: lead.name || '',
    phone: lead.phone || '',
    area: lead.area || '',
  };
}

/** Job form values taken from a lead: same source and service, its notes as the job description. */
export function jobFormFromLead(lead, today) {
  return {
    ...emptyJobForm(today),
    source: lead.source || '',
    service: lead.service || '',
    description: (lead.notes || '').slice(0, 2000),
  };
}

/** Customers sorted for picking: matches by name first, then the rest; at most `limit`. */
export function pickCustomers(customers, query, limit = 6) {
  const q = normalizeText(query);
  const list = customers.filter((c) => matchesCustomer(c, query));
  if (q) list.sort((a, b) => Number(!normalizeText(a.name).startsWith(q)) - Number(!normalizeText(b.name).startsWith(q)));
  return list.slice(0, limit);
}
