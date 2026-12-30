// A small company for the tests of the reports, with rows the way the database sends them.
import { firstMonthFor } from './payroll.js';

export const currency = 'KWD';
export const timeZone = 'Asia/Kuwait';
export const today = '2026-12-22';

export const NOV = { from: '2026-11-01', to: '2026-11-30' };
export const DEC = { from: '2026-12-01', to: '2026-12-31' };

// ---------- Rows the way the database sends them ----------

export const EMPTY = { jobs: [], customers: [], invoices: [], jobParts: [], invoiceParts: [], moves: [], parts: [], leads: [], expenses: [], payroll: { people: [], terms: [], items: [] }, staff: [] };

export const job = (number, done_on, charge, extra = {}) => ({
  id: `j${number}`,
  number,
  customer_id: 'c1',
  technician_id: null,
  source: null,
  service: null,
  status: 'completed',
  scheduled_on: done_on,
  done_on,
  charge,
  parts_cost: 0,
  parts_price: 0,
  parts_sold_cost: 0,
  ...extra,
});
export const invoice = (number, issued_on, subtotal, extra = {}) => {
  const vat = extra.vat_amount || 0;
  return {
    id: `i${number}`,
    number,
    job_id: null,
    customer_id: 'c1',
    bill_name: 'Someone',
    status: 'issued',
    issued_on,
    due_on: issued_on,
    subtotal,
    vat_rate: 0,
    vat_amount: 0,
    total: subtotal + vat,
    paid_amount: 0,
    counts_in_profit: true,
    parts_sales: 0,
    parts_cost: 0,
    payments: [],
    ...extra,
  };
};
export const expense = (id, spent_on, amount, category = 'fuel', extra = {}) => ({ id, spent_on, amount, category, lead_source: null, paid_to: null, note: null, created_at: id, updated_at: id, ...extra });
export const lead = (id, created_at, source, extra = {}) => ({ id, source, stage: 'new', lost_reason: null, created_at, closed_at: null, ...extra });
export const move = (id, kind, moved_on, cost, extra = {}) => ({ id, kind, moved_on, part_id: 'p1', quantity: kind === 'out' ? -1 : 1, unit_cost: cost, cost, supplier: null, note: null, ...extra });
export const jobPart = (id, job_id, part_id, name, quantity, total_cost, price_total = null) => ({ id, job_id, part_id, name, quantity, total_cost, unit_price: price_total === null ? null : price_total / quantity, price_total: price_total ?? 0 });
export const invoicePart = (id, invoice_id, part_id, description, quantity, line_total, cost_total) => ({ id, invoice_id, part_id, description, quantity, line_total, cost_total });

/** people: [{ id, since, basic, payDay, timing, items }]. */
export function payroll(people, startDay = 1) {
  const terms = people.map((p) => {
    const t = { payDay: p.payDay ?? 25, timing: p.timing ?? 'same' };
    return { staff_id: p.id, from_month: `${firstMonthFor(p.since, t, startDay)}-01`, stopped: false, stopped_on: null, basic: p.basic, housing: 0, transport: 0, other_allowance: 0, pay_day: t.payDay, timing: t.timing };
  });
  return {
    people: people.map((p) => ({ staff_id: p.id, since: p.since, updated_at: '' })),
    terms,
    items: people.flatMap((p) => (p.items || []).map((i, n) => ({ id: `${p.id}-${n}`, staff_id: p.id, month: `${i.month}-01`, kind: i.kind, amount: i.amount, given_on: null, note: null, created_at: String(n) }))),
  };
}

// ---------- A small company, worked out by hand ----------

export const company = {
  customers: [
    { id: 'c1', name: 'Fahad', area: 'Salmiya' },
    { id: 'c2', name: 'Al Noor Clinic', area: 'Hawally' },
    { id: 'c3', name: 'Mona', area: null },
  ],
  staff: [
    { id: 's1', name: 'Ahmed', active: true, is_technician: true },
    { id: 's2', name: 'Ravi', active: true, is_technician: true },
  ],
  parts: [
    { id: 'p1', name: 'Capacitor 45uF', unit: 'piece' },
    { id: 'p2', name: 'Copper pipe', unit: 'meter' },
  ],
  jobs: [
    job(1, '2026-10-12', 900, { customer_id: 'c1', source: 'whatsapp', service: 'repair', technician_id: 's1' }),
    job(2, '2026-11-20', 1200, { customer_id: 'c1', source: 'whatsapp', service: 'installation', technician_id: 's1', parts_cost: 100, parts_price: 250, parts_sold_cost: 80 }),
    job(3, '2026-11-28', 400, { customer_id: 'c2', source: 'google', service: 'cleaning', technician_id: 's2' }),
    job(4, '2026-11-02', 150, { customer_id: 'c2', technician_id: 's1', parts_cost: 10 }),
    job(5, '2026-12-05', 1500, { customer_id: 'c1', source: 'whatsapp', service: 'repair', technician_id: 's1', parts_cost: 60 }),
    { ...job(6, null, 700), status: 'scheduled', scheduled_on: '2026-12-20' },
  ],
  jobParts: [
    jobPart('a', 'j2', 'p1', 'Capacitor', 2, 80, 250),
    jobPart('b', 'j2', null, 'Gas', 1, 20),
    jobPart('c', 'j4', 'p2', 'Pipe', 2.5, 10),
    jobPart('d', 'j5', 'p1', 'Capacitor', 1.5, 60),
  ],
  invoices: [
    invoice(1, '2026-11-15', 300, { customer_id: 'c3', parts_sales: 90, parts_cost: 40 }),
    invoice(2, '2026-11-16', 999, { status: 'void' }),
    invoice(3, '2026-11-17', 888, { counts_in_profit: false }),
    invoice(4, '2026-11-21', 1200, { job_id: 'j2' }),
    invoice(5, '2026-12-02', 200),
  ],
  invoiceParts: [invoicePart('l1', 'i1', 'p1', 'Capacitor', 3, 90, 40)],
  moves: [move('m1', 'out', '2026-11-03', 15), move('m2', 'in', '2026-11-04', 500, { quantity: 20, supplier: 'Al Ahli', unit_cost: 25 }), move('m3', 'out', '2026-12-03', 5)],
  expenses: [
    expense('e1', '2026-11-10', 80, 'marketing', { lead_source: 'google' }),
    expense('e2', '2026-11-12', 20, 'marketing'),
    expense('e3', '2026-11-30', 600, 'rent'),
    expense('e4', '2026-12-01', 25.5, 'fuel'),
    expense('e5', '2026-12-28', 600, 'rent'),
  ],
  leads: [
    lead('l1', '2026-11-05T08:00:00Z', 'google', { stage: 'won', closed_at: '2026-11-06T08:00:00Z' }),
    lead('l2', '2026-11-07T08:00:00Z', 'google', { stage: 'lost', lost_reason: 'price', closed_at: '2026-11-09T08:00:00Z' }),
    lead('l3', '2026-11-08T08:00:00Z', 'whatsapp', { stage: 'lost', lost_reason: 'price', closed_at: '2026-11-09T08:00:00Z' }),
    lead('l4', '2026-11-09T08:00:00Z', 'whatsapp', { stage: 'lost', lost_reason: null, closed_at: '2026-12-09T08:00:00Z' }),
    lead('l5', '2026-11-10T08:00:00Z', 'instagram'),
  ],
  payroll: payroll([
    { id: 's1', since: '2026-09-01', basic: 300, items: [{ month: '2026-11', kind: 'bonus', amount: 50 }, { month: '2026-11', kind: 'deduction', amount: 20 }, { month: '2026-11', kind: 'advance', amount: 100 }] },
    { id: 's2', since: '2026-11-01', basic: 250, payDay: 28 },
  ]),
};
