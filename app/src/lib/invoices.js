// Invoices: totals, VAT, payment status, the lists and the rules, kept apart from the screens so they can be tested.
// All money is in whole minor units (fils, halalas, cents) so totals never drift.
// The database works out the same numbers in the same way, so both always agree.
import { toDecimalString, toMinor, decimalsFor } from './money.js';
import { normalizeText } from './leads.js';
import { hundredthsToString, jobNumber, lineTotal, toHundredths } from './jobs.js';
import { addDays } from './time.js';

export const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'cheque', 'link', 'other'];
/** Quick choices for when the invoice must be paid, in days after the issue day (0 = on receipt). */
export const DUE_PRESETS = [0, 7, 15, 30];
export const STATE_TONE = { unpaid: 'sky', partial: 'amber', overdue: 'red', paid: 'green', void: 'neutral' };
export const TABS = ['toInvoice', 'unpaid', 'overdue', 'paid', 'void', 'all'];
export const MAX_LINES = 50;
export const MAX_VAT = 50;

/** INV-0001 style number shown to people. */
export function invoiceNumber(n) {
  return `INV-${String(n).padStart(4, '0')}`;
}

const toLatinDigits = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[\s,]/g, '')
    .trim();

/**
 * An amount typed by a person, in minor units, refusing more decimals than the currency has
 * (so "1.2345" KWD is an error, not silently rounded). null when it is not a valid amount.
 */
export function exactMinor(value, currency) {
  const s = toLatinDigits(value);
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  if ((m[2] || '').length > decimalsFor(currency)) return null;
  return toMinor(s, currency);
}

/**
 * A VAT rate like "5", "15" or "7.5" as hundredths of a percent (5% -> 500).
 * From 0 to 50, at most 2 decimals. null when it is not a valid rate.
 */
export function vatBasis(value) {
  if (value === null || value === undefined || value === '') return 0;
  const s = toLatinDigits(typeof value === 'number' ? String(value) : value).replace(/%$/, '');
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
  return n <= MAX_VAT * 100 ? n : null;
}

/** 500 -> "5", 750 -> "7.5", 1525 -> "15.25". */
export function basisToString(basis) {
  const whole = Math.floor(basis / 100);
  const frac = basis % 100;
  if (!frac) return String(whole);
  return `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}

/** VAT on an amount, rounded half away from zero to the currency (like the database). */
export function vatOf(subtotalMinor, basis) {
  if (!basis || subtotalMinor <= 0) return 0;
  const exact = BigInt(subtotalMinor) * BigInt(basis);
  const whole = exact / 10000n;
  const rest = exact % 10000n;
  return Number(rest >= 5000n ? whole + 1n : whole);
}

// partId: a part from the parts list (invoices without a job only). unitCost: the cost of one kept on a saved line.
export const emptyLine = () => ({ key: Math.random().toString(36).slice(2), description: '', quantity: '1', unitPrice: '', partId: '', unitCost: null });

/** Days between two "YYYY-MM-DD" days (b - a). */
export function daysBetween(a, b) {
  const t = (k) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** The first line of a new invoice: what was done, for the job's charge. */
export function defaultLineText(job, serviceLabel, t) {
  const desc = (job.description || '').replace(/\s+/g, ' ').trim();
  const text = [serviceLabel, desc].filter(Boolean).join(': ');
  return (text || t('invoices.form.defaultLine', { number: jobNumber(job.number) })).slice(0, 300);
}

/**
 * Form values for a new invoice made from a Done job.
 * settings: { payment_days } from the company. serviceLabel: the job's service in the person's language.
 * parts (optional): the job's part lines. Parts with a customer price get their own invoice line,
 * and the first line is the service charge (the rest of the job's charge). The total is always the job's charge.
 */
export function invoiceFormFromJob(job, { today, currency, paymentDays = 0, lineText, parts = [] }) {
  const customer = job.customer || {};
  const charge = toMinor(job.charge ?? 0, currency) ?? 0;
  const days = Number.isInteger(paymentDays) && paymentDays >= 0 ? paymentDays : 0;
  const priced = parts
    .filter((p) => p.unit_price !== null && p.unit_price !== undefined && (toMinor(p.unit_price, currency) ?? 0) > 0)
    .map((p) => ({ ...p, total: toMinor(p.price_total ?? 0, currency) ?? 0 }));
  const partsPrice = priced.reduce((sum, p) => sum + p.total, 0);
  let lines = [{ ...emptyLine(), description: lineText, quantity: '1', unitPrice: charge ? toDecimalString(charge, currency) : '' }];
  // Only split when the numbers add up exactly to the job's charge.
  if (priced.length > 0 && partsPrice <= charge && priced.length < MAX_LINES) {
    const service = charge - partsPrice;
    const partLines = priced.map((p) => ({
      ...emptyLine(),
      description: String(p.name || '').slice(0, 300),
      quantity: hundredthsToString(toHundredths(String(p.quantity)) ?? 100),
      unitPrice: toDecimalString(toMinor(p.unit_price, currency) ?? 0, currency),
    }));
    const check = partLines.reduce((sum, l) => sum + lineTotal(toHundredths(l.quantity) ?? 0, toMinor(l.unitPrice, currency) ?? 0), 0);
    if (check === partsPrice) {
      lines = [...(service > 0 ? [{ ...emptyLine(), description: lineText, quantity: '1', unitPrice: toDecimalString(service, currency) }] : []), ...partLines];
    }
  }
  return {
    billName: customer.name || '',
    billAddress: [customer.area, customer.address].filter(Boolean).join(', ').slice(0, 500),
    issuedOn: today,
    dueOn: addDays(today, days),
    notes: '',
    lines,
  };
}

/** A blank invoice typed by hand (no job): one empty line, due after the company's usual days. */
export function emptyInvoiceForm({ today, paymentDays = 0 }) {
  const days = Number.isInteger(paymentDays) && paymentDays >= 0 ? paymentDays : 0;
  return { billName: '', billAddress: '', issuedOn: today, dueOn: addDays(today, days), notes: '', countsInProfit: true, lines: [emptyLine()] };
}

/** What a customer's bill-to address looks like on an invoice: "Salmiya, Block 10, Street 5". */
export function billAddressOf(customer) {
  if (!customer) return '';
  return [customer.area, customer.address].filter(Boolean).join(', ').slice(0, 500);
}

/** Done jobs of this customer still waiting for an invoice (to avoid billing the same work twice). */
export function unbilledJobsOf(customerId, waitingJobs) {
  if (!customerId) return [];
  return waitingJobs.filter((j) => j.customer_id === customerId);
}

/**
 * Revenue from invoices made without a job, in minor units: amount before VAT, counted on the
 * invoice date. Left out: void invoices, invoices set not to count in profit, and invoices made
 * from a job (those are already counted with the job).
 */
export function manualRevenue(invoices, { currency, first, last }) {
  let sum = 0;
  for (const inv of invoices) {
    if (inv.job_id || inv.status !== 'issued' || inv.counts_in_profit === false || inv.issued_on < first || inv.issued_on > last) continue;
    sum += toMinor(inv.subtotal ?? 0, currency) ?? 0;
  }
  return sum;
}

/**
 * Parts sold on invoices made without a job (same invoices as manualRevenue), in minor units:
 * sales = what the customer paid for those parts (already inside manualRevenue), cost = what they cost you.
 */
export function manualPartsMoney(invoices, { currency, first, last }) {
  let sales = 0;
  let cost = 0;
  for (const inv of invoices) {
    if (inv.job_id || inv.status !== 'issued' || inv.counts_in_profit === false || inv.issued_on < first || inv.issued_on > last) continue;
    sales += toMinor(inv.parts_sales ?? 0, currency) ?? 0;
    cost += toMinor(inv.parts_cost ?? 0, currency) ?? 0;
  }
  return { sales, cost };
}

/**
 * Cost of the parts on an invoice form while typing (minor units): lines linked to the parts list only.
 * A saved line keeps its own cost; a new line uses the part's cost now. catalog: Map id -> part.
 */
export function formPartsCost(form, catalog, currency) {
  let cost = 0;
  let sales = 0;
  for (const l of form.lines) {
    if (!l.partId) continue;
    const h = toHundredths(l.quantity);
    if (!h) continue;
    const part = catalog.get(l.partId);
    const unit = l.unitCost !== null && l.unitCost !== undefined ? toMinor(l.unitCost, currency) ?? 0 : part ? toMinor(part.unit_cost ?? 0, currency) ?? 0 : 0;
    cost += lineTotal(h, unit);
    const price = String(l.unitPrice).trim() ? exactMinor(l.unitPrice, currency) : 0;
    if (price !== null && price >= 0) sales += lineTotal(h, price);
  }
  return { cost, sales, profit: sales - cost };
}

/** A saved invoice (with its lines) as form values. */
export function invoiceToForm(inv, lines, currency) {
  return {
    billName: inv.bill_name || '',
    billAddress: inv.bill_address || '',
    issuedOn: inv.issued_on,
    dueOn: inv.due_on,
    notes: inv.notes || '',
    ...(inv.job_id ? {} : { countsInProfit: inv.counts_in_profit !== false }),
    lines: lines.map((l) => ({
      key: l.id,
      description: l.description,
      quantity: hundredthsToString(toHundredths(String(l.quantity)) ?? 100),
      unitPrice: toDecimalString(toMinor(l.unit_price, currency) ?? 0, currency),
      partId: l.part_id || '',
      unitCost: l.part_id && l.unit_cost !== null && l.unit_cost !== undefined ? l.unit_cost : null,
    })),
  };
}

/** Totals while typing (empty or invalid lines count as 0). basis: VAT in hundredths of a percent. */
export function formTotals(form, currency, basis = 0) {
  let subtotal = 0;
  const lines = form.lines.map((l) => {
    const h = toHundredths(l.quantity);
    const unit = String(l.unitPrice).trim() ? exactMinor(l.unitPrice, currency) : 0;
    const total = h && unit !== null && unit >= 0 ? lineTotal(h, unit) : 0;
    subtotal += total;
    return total;
  });
  const vat = vatOf(subtotal, basis);
  return { lines, subtotal, vat, total: subtotal + vat };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX = (currency) => toMinor('99999999999', currency);

/**
 * Check the invoice form. Returns { errors, lineErrors } or { invoice, lines } ready for save_invoice.
 */
export function validateInvoice(form, currency, { today }) {
  const errors = {};
  const lineErrors = {};
  const name = form.billName.trim();
  if (!name) errors.billName = 'errors.required';
  else if (name.length > 120) errors.billName = 'errors.tooLong';
  if (form.billAddress.trim().length > 500) errors.billAddress = 'errors.tooLong';
  if (form.notes.trim().length > 1000) errors.notes = 'errors.tooLong';
  if (!DATE_RE.test(form.issuedOn || '')) errors.issuedOn = 'errors.invalidDate';
  else if (form.issuedOn > today) errors.issuedOn = 'invoices.form.issuedInFuture';
  if (!DATE_RE.test(form.dueOn || '')) errors.dueOn = 'errors.invalidDate';
  else if (!errors.issuedOn && form.dueOn < form.issuedOn) errors.dueOn = 'invoices.form.dueBeforeIssue';

  const lines = [];
  let subtotal = 0;
  form.lines.forEach((l) => {
    const blank = !l.description.trim() && !String(l.unitPrice).trim() && (!String(l.quantity).trim() || toHundredths(l.quantity) === 100);
    if (blank) return; // an untouched empty line is simply skipped
    const e = {};
    const desc = l.description.trim();
    if (!desc) e.description = 'invoices.form.lineNeedsText';
    else if (desc.length > 300) e.description = 'errors.tooLong';
    const h = toHundredths(l.quantity);
    if (h === null) e.quantity = 'errors.invalidQuantity';
    let unit = 0;
    if (String(l.unitPrice).trim()) {
      const u = exactMinor(l.unitPrice, currency);
      if (u === null || u < 0 || u > MAX(currency)) e.unitPrice = 'errors.invalidAmount';
      else unit = u;
    }
    if (Object.keys(e).length) {
      lineErrors[l.key] = e;
      return;
    }
    subtotal += lineTotal(h, unit);
    const line = { description: desc, quantity: hundredthsToString(h), unit_price: toDecimalString(unit, currency) };
    // A part from the parts list (invoices without a job): it leaves stock and its cost comes off profit.
    if (l.partId) line.part_id = l.partId;
    lines.push(line);
  });
  if (!Object.keys(lineErrors).length) {
    if (lines.length === 0) errors.lines = 'invoices.form.needsLine';
    else if (lines.length > MAX_LINES) errors.lines = 'invoices.form.tooManyLines';
    else if (subtotal <= 0) errors.lines = 'invoices.form.needsAmount';
    else if (subtotal > MAX(currency)) errors.lines = 'errors.invalidAmount';
  }

  if (Object.keys(errors).length || Object.keys(lineErrors).length) return { errors, lineErrors };
  return {
    invoice: {
      bill_name: name,
      bill_address: form.billAddress.trim() || null,
      issued_on: form.issuedOn,
      due_on: form.dueOn,
      notes: form.notes.trim() || null,
      // Only used for invoices without a job (the database ignores it for job invoices).
      ...(typeof form.countsInProfit === 'boolean' ? { counts_in_profit: form.countsInProfit } : {}),
    },
    lines,
    subtotal,
  };
}

/** Money of a saved invoice, in minor units. */
export function invoiceMoney(inv, currency) {
  const m = (v) => toMinor(v ?? 0, currency) ?? 0;
  const subtotal = m(inv.subtotal);
  const vat = m(inv.vat_amount);
  const total = m(inv.total);
  const paid = m(inv.paid_amount);
  return { subtotal, vat, total, paid, balance: inv.status === 'void' ? 0 : Math.max(0, total - paid) };
}

/**
 * Where the invoice stands: 'void', 'paid', 'overdue' (due day passed, money still owed),
 * 'partial' (some paid, not late yet) or 'unpaid'.
 */
export function paymentState(inv, today, currency) {
  if (inv.status === 'void') return 'void';
  const { paid, balance } = invoiceMoney(inv, currency);
  if (balance === 0) return 'paid';
  if (inv.due_on && inv.due_on < today) return 'overdue';
  return paid > 0 ? 'partial' : 'unpaid';
}

/** The invoice that counts for a job (a voided one doesn't). Jobs come with invoices: [{ id, number, status }]. */
export function activeInvoice(job) {
  return (job?.invoices || []).find((i) => i.status === 'issued') || null;
}

/** Done jobs that still need an invoice, oldest first (so nothing waits forever). */
export function jobsToInvoice(jobs) {
  return jobs
    .filter((j) => j.status === 'completed' && !activeInvoice(j))
    .sort((a, b) => (a.done_on || '').localeCompare(b.done_on || '') || a.number - b.number);
}

const digits = (s) => String(s || '').replace(/\D/g, '');

/** Search by invoice number (INV-0012 or 12), job number (J-0005), customer name or phone. */
export function matchesInvoice(inv, query) {
  const raw = String(query || '').trim();
  if (!raw) return true;
  const latin = toLatinDigits(raw);
  const num = /^(?:inv)?-?0*(\d+)$/i.exec(latin);
  if (num && Number(num[1]) === inv.number) return true;
  const job = /^j-?0*(\d+)$/i.exec(latin);
  if (job) return Boolean(inv.job) && Number(job[1]) === inv.job.number;
  const q = normalizeText(raw);
  if (normalizeText(inv.bill_name).includes(q) || normalizeText(inv.customer?.name).includes(q)) return true;
  const qd = digits(latin).replace(/^0+/, '');
  return qd.length >= 3 && digits(inv.bill_phone || inv.customer?.phone).includes(qd);
}

/** Tabs: unpaid (all money still owed, late or not), overdue, paid, void, all. */
export function filterInvoices(invoices, { tab = 'unpaid', query = '', today, currency }) {
  return invoices.filter((inv) => {
    const state = paymentState(inv, today, currency);
    if (tab === 'unpaid' && !['unpaid', 'partial', 'overdue'].includes(state)) return false;
    if (tab === 'overdue' && state !== 'overdue') return false;
    if (tab === 'paid' && state !== 'paid') return false;
    if (tab === 'void' && state !== 'void') return false;
    return matchesInvoice(inv, query);
  });
}

/** Money still owed: the one due first at the top. Everything else: newest first. */
export function sortInvoices(invoices, tab) {
  const list = [...invoices];
  if (tab === 'unpaid' || tab === 'overdue') {
    return list.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.number - b.number);
  }
  return list.sort((a, b) => b.issued_on.localeCompare(a.issued_on) || b.number - a.number);
}

/**
 * Numbers for the top of the Invoices page and the dashboard.
 * Collected = payments received between first and last (company days), whatever invoice they are for.
 */
export function invoiceStats(invoices, { currency, today, first, last }) {
  const s = { unpaidCount: 0, unpaid: 0, overdueCount: 0, overdue: 0, collected: 0, collectedCount: 0, count: { unpaid: 0, overdue: 0, paid: 0, void: 0 } };
  for (const inv of invoices) {
    const state = paymentState(inv, today, currency);
    const { balance } = invoiceMoney(inv, currency);
    if (state === 'void') s.count.void += 1;
    else if (state === 'paid') s.count.paid += 1;
    else {
      s.count.unpaid += 1;
      s.unpaidCount += 1;
      s.unpaid += balance;
      if (state === 'overdue') {
        s.count.overdue += 1;
        s.overdueCount += 1;
        s.overdue += balance;
      }
    }
    for (const p of inv.payments || []) {
      if (p.paid_on >= first && p.paid_on <= last) {
        s.collected += toMinor(p.amount, currency) ?? 0;
        s.collectedCount += 1;
      }
    }
  }
  return s;
}

/** The invoice as it looks right after a payment is added or removed (before the database answers). */
export function withPayments(inv, payments, currency) {
  const paid = payments.reduce((sum, p) => sum + (toMinor(p.amount, currency) ?? 0), 0);
  return { ...inv, payments, paid_amount: toDecimalString(paid, currency) };
}

// ---------- Payments ----------

export function emptyPaymentForm(balanceMinor, currency, today) {
  return { amount: balanceMinor > 0 ? toDecimalString(balanceMinor, currency) : '', paidOn: today, method: 'cash', reference: '' };
}

/** Returns { errors } or { row } for invoice_payments. */
export function validatePayment(form, { balance, currency, today }) {
  const errors = {};
  const amount = exactMinor(form.amount, currency);
  if (!String(form.amount).trim()) errors.amount = 'errors.required';
  else if (amount === null || amount <= 0) errors.amount = 'errors.invalidAmount';
  else if (amount > balance) errors.amount = 'invoices.payment.tooMuch';
  if (!DATE_RE.test(form.paidOn || '')) errors.paidOn = 'errors.invalidDate';
  else if (form.paidOn > today) errors.paidOn = 'invoices.payment.inFuture';
  if (!PAYMENT_METHODS.includes(form.method)) errors.method = 'errors.required';
  if (form.reference.trim().length > 120) errors.reference = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };
  return {
    row: { amount: toDecimalString(amount, currency), paid_on: form.paidOn, method: form.method, reference: form.reference.trim() || null },
  };
}

// ---------- Company invoice details (Settings) ----------

export function settingsToForm(c = {}) {
  const basis = vatBasis(c.vat_rate ?? 0) ?? 0;
  return {
    vatRate: basis ? basisToString(basis) : '',
    vatNumber: c.vat_number || '',
    address: c.invoice_address || '',
    phone: c.invoice_phone || '',
    email: c.invoice_email || '',
    paymentDays: String(c.payment_days ?? 0),
    footer: c.invoice_footer || '',
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns { errors } or { row } for the companies table. */
export function validateSettings(form) {
  const errors = {};
  const basis = vatBasis(form.vatRate.trim());
  if (basis === null) errors.vatRate = 'invoices.settings.vatInvalid';
  const days = Number(toLatinDigits(form.paymentDays) || '0');
  if (!/^\d{1,3}$/.test(toLatinDigits(form.paymentDays) || '0') || days > 365) errors.paymentDays = 'invoices.settings.daysInvalid';
  if (form.vatNumber.trim().length > 30) errors.vatNumber = 'errors.tooLong';
  if (form.address.trim().length > 300) errors.address = 'errors.tooLong';
  if (form.phone.trim().length > 60) errors.phone = 'errors.tooLong';
  const email = form.email.trim();
  if (email.length > 120) errors.email = 'errors.tooLong';
  else if (email && !EMAIL_RE.test(email)) errors.email = 'errors.invalidEmail';
  if (form.footer.trim().length > 1000) errors.footer = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };
  return {
    row: {
      vat_rate: basisToString(basis),
      vat_number: form.vatNumber.trim() || null,
      invoice_address: form.address.trim() || null,
      invoice_phone: form.phone.trim() || null,
      invoice_email: email || null,
      payment_days: days,
      invoice_footer: form.footer.trim() || null,
    },
  };
}

/** A tax invoice shows the VAT; a plain invoice doesn't mention it. */
export function isTaxInvoice(inv) {
  return (vatBasis(inv.vat_rate ?? 0) ?? 0) > 0 || Boolean(inv.seller?.vat_number);
}

/** Plain amount for the printed invoice, e.g. "1,250.500" (Latin digits in Arabic too). */
export function formatAmount(minor, currency, lang = 'en') {
  const d = decimalsFor(currency);
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-KW', { minimumFractionDigits: d, maximumFractionDigits: d }).format(
    Number(toDecimalString(minor, currency)),
  );
}

/** WhatsApp link with a ready message. Without a phone, WhatsApp asks who to send it to. */
export function whatsappShare(phoneE164, text) {
  const d = digits(phoneE164);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
