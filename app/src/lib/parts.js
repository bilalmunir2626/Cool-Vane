// Parts list and stock: units, quantities, stock levels, checks for the forms, and the history of a part.
// Money is in whole minor units (fils, halalas, cents). Quantities are in hundredths (2.5 -> 250),
// so nothing drifts the way decimals do in JavaScript.
import { toDecimalString, toMinor } from './money.js';
import { hundredthsToString, jobMoney, lineTotal, toHundredths } from './jobs.js';
import { exactMinor, manualPartsMoney } from './invoices.js';
import { normalizeText } from './leads.js';

// The same list the database accepts.
export const UNITS = ['piece', 'set', 'box', 'pack', 'roll', 'meter', 'kg', 'liter'];
// Stock record kinds (database): opening = starting stock, in = bought, out = taken out without a job, adjust = count fixed.
export const MOVE_KINDS = ['opening', 'in', 'out', 'adjust'];
// What the stock pop-up can do.
export const STOCK_MODES = ['in', 'out', 'count'];
export const TABS = ['all', 'low', 'archived'];
export const SORTS = ['name', 'stock', 'value'];
export const STATE_TONE = { ok: 'green', low: 'amber', out: 'red', untracked: 'neutral' };

const MAX_QTY = 99999999; // 999,999.99 in hundredths (the same limit as quantities on a job)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MONEY = (currency) => toMinor('99999999999', currency);

const toLatin = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[\s,]/g, '')
    .trim();

/**
 * A quantity from the database (number or text, can be below zero) in hundredths: "-2.50" -> -250.
 * Returns 0 for empty values.
 */
export function qtyFromDb(value) {
  if (value === null || value === undefined || value === '') return 0;
  const s = typeof value === 'number' ? value.toFixed(2) : String(value).trim();
  const m = /^(-)?(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) return 0;
  const frac = (m[3] || '').padEnd(2, '0');
  const n = Number(m[2]) * 100 + Number(frac.slice(0, 2)) + (Number(frac[2] || 0) >= 5 ? 1 : 0);
  return m[1] && n !== 0 ? -n : n;
}

/** A typed amount of stock that may be 0 (a count, a starting stock): hundredths, or null when invalid. */
export function toCount(value) {
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(toLatin(value));
  if (!m || (!m[1] && !m[2])) return null;
  const n = Number(m[1] || '0') * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(n) || n > MAX_QTY) return null;
  return n;
}

/** Hundredths as text for saving: -250 -> "-2.5". */
export function qtyToString(h) {
  return h < 0 ? `-${hundredthsToString(-h)}` : hundredthsToString(h);
}

/** Hundredths for people: 125000 -> "1,250", -250 -> "-2.5". Latin digits in Arabic too. */
export function formatQty(h, lang = 'en') {
  const locale = lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-US';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(h / 100);
}

/** One part from the database with its numbers ready to use (minor units and hundredths). */
export function partNumbers(part, currency) {
  const inStock = qtyFromDb(part.in_stock);
  const reserved = qtyFromDb(part.reserved);
  const cost = toMinor(part.unit_cost ?? 0, currency) ?? 0;
  const sell = part.sell_price === null || part.sell_price === undefined ? null : toMinor(part.sell_price, currency);
  const lowAt = part.low_at === null || part.low_at === undefined ? null : qtyFromDb(part.low_at);
  // Stock value at cost: only what is really on the shelf counts.
  const value = part.track_stock && inStock > 0 ? lineTotal(inStock, cost) : 0;
  // Markup on cost, e.g. cost 4, price 5 -> 25%.
  const markup = sell !== null && cost > 0 ? Math.round(((sell - cost) / cost) * 1000) / 10 : null;
  return { inStock, reserved, available: inStock - reserved, cost, sell, lowAt, value, markup };
}

/** ok | low | out | untracked */
export function stockState(part) {
  if (!part.track_stock) return 'untracked';
  const inStock = qtyFromDb(part.in_stock);
  if (inStock <= 0) return 'out';
  if (part.low_at !== null && part.low_at !== undefined && inStock <= qtyFromDb(part.low_at)) return 'low';
  return 'ok';
}

/** Numbers for the top of the Parts page (active parts only). */
export function partStats(parts, currency) {
  const s = { count: 0, value: 0, low: 0, out: 0, archived: 0 };
  for (const p of parts) {
    if (!p.active) {
      s.archived += 1;
      continue;
    }
    s.count += 1;
    s.value += partNumbers(p, currency).value;
    const st = stockState(p);
    if (st === 'low') s.low += 1;
    if (st === 'out') s.out += 1;
  }
  return s;
}

/** Search by name or code. */
export function matchesPart(part, query) {
  const q = normalizeText(query);
  if (!q) return true;
  return normalizeText(part.name).includes(q) || normalizeText(part.code).includes(q);
}

/** Tabs: all (active parts), low (active, low or out of stock), archived. */
export function filterParts(parts, { tab = 'all', query = '' } = {}) {
  return parts.filter((p) => {
    if (tab === 'archived' ? p.active : !p.active) return false;
    if (tab === 'low' && !['low', 'out'].includes(stockState(p))) return false;
    return matchesPart(p, query);
  });
}

export function tabCounts(parts) {
  return {
    all: parts.filter((p) => p.active).length,
    low: parts.filter((p) => p.active && ['low', 'out'].includes(stockState(p))).length,
    archived: parts.filter((p) => !p.active).length,
  };
}

/** name: A to Z. stock: lowest first (parts not counted last). value: highest stock value first. */
export function sortParts(parts, sort, currency, lang = 'en') {
  const byName = (a, b) => a.name.localeCompare(b.name, lang);
  const list = [...parts];
  if (sort === 'stock') {
    return list.sort((a, b) => Number(!a.track_stock) - Number(!b.track_stock) || qtyFromDb(a.in_stock) - qtyFromDb(b.in_stock) || byName(a, b));
  }
  if (sort === 'value') return list.sort((a, b) => partNumbers(b, currency).value - partNumbers(a, currency).value || byName(a, b));
  return list.sort(byName);
}

/** Parts to offer while typing a part name on a job: active ones, names starting with the text first. */
export function pickParts(parts, query, limit = 6) {
  const q = normalizeText(query);
  if (!q) return [];
  const list = parts.filter((p) => p.active && matchesPart(p, query));
  list.sort((a, b) => Number(!normalizeText(a.name).startsWith(q)) - Number(!normalizeText(b.name).startsWith(q)) || a.name.localeCompare(b.name));
  return list.slice(0, limit);
}

/** Another part with the same name (any capitals, extra spaces, Arabic letter forms). */
export function findSameName(parts, name, exceptId = null) {
  const n = normalizeText(name);
  if (!n) return null;
  return parts.find((p) => p.id !== exceptId && normalizeText(p.name) === n) || null;
}

export function findSameCode(parts, code, exceptId = null) {
  const c = String(code || '').trim().toLowerCase();
  if (!c) return null;
  return parts.find((p) => p.id !== exceptId && String(p.code || '').toLowerCase() === c) || null;
}

// ---------- Part form ----------

export function emptyPartForm() {
  return { name: '', code: '', unit: 'piece', unitCost: '', sellPrice: '', trackStock: true, opening: '', lowAt: '', notes: '' };
}

export function partToForm(part, currency) {
  const money = (v) => (v === null || v === undefined ? '' : toDecimalString(toMinor(v, currency) ?? 0, currency));
  return {
    name: part.name || '',
    code: part.code || '',
    unit: UNITS.includes(part.unit) ? part.unit : 'piece',
    unitCost: money(part.unit_cost),
    sellPrice: money(part.sell_price),
    trackStock: Boolean(part.track_stock),
    opening: '',
    lowAt: part.low_at === null || part.low_at === undefined ? '' : hundredthsToString(qtyFromDb(part.low_at)),
    notes: part.notes || '',
  };
}

/**
 * Check the part form. Returns { errors } or { part, opening } ready for save_part.
 * parts: the whole list (to catch a second part with the same name or code).
 */
export function validatePart(form, currency, parts = [], exceptId = null) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'errors.required';
  else if (name.length > 120) errors.name = 'errors.tooLong';
  else if (findSameName(parts, name, exceptId)) errors.name = 'errors.duplicateName';
  const code = form.code.trim();
  if (code.length > 40) errors.code = 'errors.tooLong';
  else if (findSameCode(parts, code, exceptId)) errors.code = 'parts.form.sameCode';
  if (!UNITS.includes(form.unit)) errors.unit = 'errors.required';

  let cost = 0;
  if (!String(form.unitCost).trim()) errors.unitCost = 'errors.required';
  else {
    // Exact amounts only: 1.2345 KWD is refused, not quietly rounded.
    cost = exactMinor(form.unitCost, currency);
    if (cost === null || cost < 0 || cost > MAX_MONEY(currency)) errors.unitCost = 'errors.invalidAmount';
  }
  let sell = null;
  if (String(form.sellPrice).trim()) {
    sell = exactMinor(form.sellPrice, currency);
    if (sell === null || sell < 0 || sell > MAX_MONEY(currency)) errors.sellPrice = 'errors.invalidAmount';
  }
  let opening = null;
  if (!exceptId && form.trackStock && String(form.opening).trim()) {
    opening = toCount(form.opening);
    if (opening === null || opening > MAX_QTY) errors.opening = 'errors.invalidQuantity';
  }
  let lowAt = null;
  if (form.trackStock && String(form.lowAt).trim()) {
    lowAt = toCount(form.lowAt);
    if (lowAt === null || lowAt > MAX_QTY) errors.lowAt = 'errors.invalidQuantity';
  }
  if (form.notes.length > 1000) errors.notes = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };
  return {
    part: {
      name,
      code: code || null,
      unit: form.unit,
      unit_cost: toDecimalString(cost, currency),
      sell_price: sell === null ? null : toDecimalString(sell, currency),
      track_stock: Boolean(form.trackStock),
      low_at: lowAt === null ? null : hundredthsToString(lowAt),
      notes: form.notes.trim() || null,
    },
    opening: opening ? hundredthsToString(opening) : null,
  };
}

// ---------- Stock pop-up: add stock, take out, correct the count ----------

export function emptyStockForm(mode, part, currency, today) {
  const cost = part ? toMinor(part.unit_cost ?? 0, currency) ?? 0 : 0;
  return {
    mode,
    quantity: '',
    unitCost: mode === 'in' && cost > 0 ? toDecimalString(cost, currency) : '',
    setCost: true,
    movedOn: today,
    supplier: '',
    note: '',
  };
}

/**
 * Check the stock pop-up. Returns { errors } or { row } with the arguments for record_stock.
 * For 'count', quantity is how many are on the shelf now (0 allowed).
 */
export function validateStock(form, { currency, today }) {
  const errors = {};
  const mode = form.mode;
  if (!STOCK_MODES.includes(mode)) return { errors: { mode: 'errors.required' } };
  const qty = mode === 'count' ? toCount(form.quantity) : toHundredths(form.quantity);
  if (!String(form.quantity).trim()) errors.quantity = 'errors.required';
  else if (qty === null || qty > MAX_QTY) errors.quantity = 'errors.invalidQuantity';
  let cost = null;
  if (mode === 'in') {
    if (!String(form.unitCost).trim()) errors.unitCost = 'errors.required';
    else {
      cost = exactMinor(form.unitCost, currency);
      if (cost === null || cost < 0 || cost > MAX_MONEY(currency)) errors.unitCost = 'errors.invalidAmount';
    }
  }
  if (!DATE_RE.test(form.movedOn || '')) errors.movedOn = 'errors.invalidDate';
  else if (form.movedOn > today) errors.movedOn = 'parts.stock.futureDay';
  else if (form.movedOn < '2000-01-01') errors.movedOn = 'errors.invalidDate';
  if (form.supplier.trim().length > 120) errors.supplier = 'errors.tooLong';
  if (form.note.trim().length > 300) errors.note = 'errors.tooLong';
  if (Object.keys(errors).length) return { errors };
  return {
    row: {
      p_kind: mode,
      p_quantity: hundredthsToString(qty),
      p_unit_cost: mode === 'in' ? toDecimalString(cost, currency) : null,
      p_moved_on: form.movedOn,
      p_supplier: mode === 'in' ? form.supplier.trim() || null : null,
      p_note: form.note.trim() || null,
      p_set_cost: mode === 'in' ? Boolean(form.setCost) : false,
    },
  };
}

/**
 * Live preview in the stock pop-up (minor units and hundredths):
 * in -> cost of what was bought; out -> cost that comes off profit; count -> difference to the stock now.
 */
export function stockPreview(form, part, currency) {
  const n = partNumbers(part, currency);
  const qty = form.mode === 'count' ? toCount(form.quantity) : toHundredths(form.quantity);
  if (qty === null) return { valid: false, after: n.inStock, diff: 0, money: 0 };
  if (form.mode === 'in') {
    const unit = String(form.unitCost).trim() ? exactMinor(form.unitCost, currency) : 0;
    return { valid: unit !== null && unit >= 0, after: n.inStock + qty, diff: qty, money: unit !== null && unit >= 0 ? lineTotal(qty, unit) : 0 };
  }
  if (form.mode === 'out') return { valid: true, after: n.inStock - qty, diff: -qty, money: lineTotal(qty, n.cost) };
  return { valid: true, after: qty, diff: qty - n.inStock, money: 0 };
}

// ---------- Money that leaves profit ----------

/**
 * Cost of stock taken out without a job between two days (company days, inclusive), in minor units.
 * Bought stock, starting stock and count fixes never count: parts only cost you when used.
 */
export function stockOutCost(moves, { currency, first, last }) {
  let total = 0;
  for (const m of moves) {
    if (m.kind !== 'out' || !m.moved_on || m.moved_on < first || m.moved_on > last) continue;
    total += toMinor(m.cost ?? 0, currency) ?? 0;
  }
  return total;
}

/**
 * Money from parts between two company days (inclusive), in minor units, for the dashboard and the Parts page.
 * jobs: Done jobs (with parts_cost, parts_price, parts_sold_cost). invoices: invoice summaries. outs: stock taken out.
 *   sold      what customers paid for parts: priced parts on Done jobs + parts on invoices without a job
 *   soldCost  what those parts cost you
 *   outCost   parts taken out without a job (damaged, lost, used in the shop)
 *   profit    sold - soldCost - outCost
 *   inService cost of parts with no price on Done jobs (inside the service charge, so not "sold")
 *   cost      every parts cost of the period: this is the "Parts" line of the monthly profit
 * Nothing is counted twice: the sold amounts are already inside revenue, and every cost appears once.
 */
export function partsMoney({ jobs = [], invoices = [], outs = [] }, { currency, first, last }) {
  let sold = 0;
  let soldCost = 0;
  let jobsCost = 0;
  for (const j of jobs) {
    if (j.status !== 'completed' || !j.done_on || j.done_on < first || j.done_on > last) continue;
    const m = jobMoney(j, currency);
    sold += m.partsPrice;
    soldCost += m.partsSoldCost;
    jobsCost += m.parts;
  }
  const inv = manualPartsMoney(invoices, { currency, first, last });
  const outCost = stockOutCost(outs, { currency, first, last });
  const inService = jobsCost - soldCost; // before invoice parts are added
  sold += inv.sales;
  soldCost += inv.cost;
  return { sold, soldCost, outCost, profit: sold - soldCost - outCost, inService, cost: jobsCost + inv.cost + outCost };
}

// ---------- History of one part ----------

/**
 * Stock records, job lines and invoice lines of one part, newest first.
 * Each entry: { key, type: 'move'|'job'|'sale', kind, day, qty (signed hundredths), effect: 'stock'|'reserved'|'none', row }
 * Job lines: Done jobs take the part off the shelf, open jobs only reserve it, cancelled jobs use nothing.
 * Invoice lines (sold without a job): take it off the shelf, unless the invoice is void.
 */
export function partHistory(moves, uses = [], sales = []) {
  const list = [];
  for (const m of moves) {
    list.push({ key: `m-${m.id}`, type: 'move', kind: m.kind, day: m.moved_on, at: m.created_at || '', qty: qtyFromDb(m.quantity), effect: 'stock', row: m });
  }
  for (const u of uses) {
    const job = u.job || {};
    const q = qtyFromDb(u.quantity);
    let effect = 'none';
    if (job.status === 'completed') effect = 'stock';
    else if (job.status === 'scheduled' || job.status === 'in_progress') effect = 'reserved';
    list.push({
      key: `j-${u.id}`,
      type: 'job',
      kind: job.status || 'scheduled',
      day: (job.status === 'completed' ? job.done_on : job.scheduled_on) || (job.created_at || '').slice(0, 10),
      at: job.created_at || '',
      qty: effect === 'stock' ? -q : q,
      effect,
      row: u,
    });
  }
  for (const l of sales) {
    const inv = l.invoice || {};
    if (inv.job_id) continue; // a job's invoice never takes stock (the job does)
    const issued = inv.status === 'issued';
    list.push({ key: `s-${l.id}`, type: 'sale', kind: inv.status || 'issued', day: inv.issued_on || '', at: inv.created_at || '', qty: issued ? -qtyFromDb(l.quantity) : 0, effect: issued ? 'stock' : 'none', row: l });
  }
  return list.sort((a, b) => (b.day || '').localeCompare(a.day || '') || (b.at || '').localeCompare(a.at || ''));
}
