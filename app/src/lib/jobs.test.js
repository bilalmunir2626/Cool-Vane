import { describe, it, expect } from 'vitest';
import {
  customerFormFromLead,
  customerSummary,
  customerTotals,
  findCustomerByPhone,
  jobCanBeDeleted,
  jobFormFromLead,
  pickCustomers,
  emptyJobForm,
  emptyPart,
  filterJobs,
  formTotals,
  hundredthsToString,
  jobMoney,
  jobNumber,
  jobStats,
  jobToForm,
  lineTotal,
  matchesJob,
  profitOf,
  sortJobs,
  toHundredths,
  validateCustomer,
  validateJob,
  withStatus,
} from './jobs.js';

const part = (over) => ({ ...emptyPart(), ...over });
const form = (over = {}) => ({ ...emptyJobForm('2026-12-15'), source: 'whatsapp', ...over });
const job = (over = {}) => ({ id: Math.random().toString(36).slice(2), number: 1, status: 'scheduled', scheduled_on: null, done_on: null, charge: 0, parts_cost: 0, ...over });

describe('job numbers', () => {
  it('shows J-0001 style numbers', () => {
    expect(jobNumber(1)).toBe('J-0001');
    expect(jobNumber(123)).toBe('J-0123');
    expect(jobNumber(12345)).toBe('J-12345');
  });
});

describe('parts and profit (same rounding as the database)', () => {
  it('reads quantities with up to 2 decimals, in Arabic digits too', () => {
    expect(toHundredths('2.5')).toBe(250);
    expect(toHundredths('١٫٥')).toBe(150);
    expect(toHundredths('3')).toBe(300);
    expect(toHundredths('0')).toBeNull();
    expect(toHundredths('1.234')).toBeNull();
    expect(toHundredths('-1')).toBeNull();
    expect(toHundredths('abc')).toBeNull();
    expect(hundredthsToString(250)).toBe('2.5');
    expect(hundredthsToString(205)).toBe('2.05');
    expect(hundredthsToString(300)).toBe('3');
  });

  it('rounds line totals half away from zero, like Postgres', () => {
    // KWD: 2.5 m x 1.333 = 3.3325 -> 3.333 (database gave 3.333)
    expect(lineTotal(250, 1333)).toBe(3333);
    // AED: 3 x 3.34 = 10.02; 0.5 x 0.01 = 0.005 -> 0.01 (database gave 0.010)
    expect(lineTotal(300, 334)).toBe(1002);
    expect(lineTotal(50, 1)).toBe(1);
    // 1.5 kg x 7.777 = 11.6655 -> 11.666 (database gave 11.666)
    expect(lineTotal(150, 7777)).toBe(11666);
  });

  it('works out profit and margin', () => {
    expect(profitOf(45500, 6583)).toEqual({ profit: 38917, margin: 85.5 });
    expect(profitOf(10000, 12000)).toEqual({ profit: -2000, margin: -20 });
    expect(profitOf(0, 500)).toEqual({ profit: -500, margin: null });
  });

  it('adds up the form while typing', () => {
    const f = form({
      charge: '45.500',
      parts: [part({ name: 'Capacitor', quantity: '1', unitCost: '3.250' }), part({ name: 'Pipe', quantity: '2.5', unitCost: '1.333' }), part({ name: 'half typed', quantity: 'x', unitCost: '5' })],
    });
    const t = formTotals(f, 'KWD');
    expect(t.lines).toEqual([3250, 3333, 0]);
    expect(t.parts).toBe(6583);
    expect(t.profit).toBe(38917);
  });

  it('reads saved jobs whether numbers come as text or numbers', () => {
    expect(jobMoney({ charge: '45.500', parts_cost: 6.583 }, 'KWD')).toMatchObject({ charge: 45500, parts: 6583, profit: 38917 });
  });
});

describe('job form', () => {
  it('builds the job and parts for saving', () => {
    const r = validateJob(form({ service: 'repair', charge: '50', parts: [part({ name: ' Fan motor ', quantity: '1', unitCost: '12.125' })] }), 'KWD');
    expect(r.job).toEqual({ source: 'whatsapp', service: 'repair', description: null, status: 'scheduled', scheduled_on: '2026-12-15', done_on: null, charge: '50.000', notes: null, technician_id: null, start_time: null, duration_min: 60 });
    expect(r.parts).toEqual([{ name: 'Fan motor', quantity: '1', unit_cost: '12.125' }]);
  });

  it('skips an untouched empty part line', () => {
    expect(validateJob(form({ parts: [part()] }), 'KWD').parts).toEqual([]);
  });

  it('points at the exact part line that is wrong', () => {
    const bad = part({ name: '', quantity: '0', unitCost: '-2' });
    const r = validateJob(form({ parts: [bad] }), 'KWD');
    expect(r.partErrors[bad.key]).toEqual({ name: 'errors.required', quantity: 'errors.invalidQuantity', unitCost: 'errors.invalidAmount' });
  });

  it('refuses a negative charge', () => {
    expect(validateJob(form({ charge: '-1' }), 'KWD').errors.charge).toBe('errors.invalidAmount');
  });

  it('keeps "done on" only for completed jobs', () => {
    expect(validateJob(form({ status: 'completed', doneOn: '2026-12-14' }), 'KWD').job.done_on).toBe('2026-12-14');
    expect(validateJob(form({ status: 'scheduled', doneOn: '2026-12-14' }), 'KWD').job.done_on).toBeNull();
  });

  it('saves the technician, start time and length', () => {
    const r = validateJob(form({ technicianId: 's1', startTime: 570, duration: 90 }), 'KWD', [], [{ id: 's1' }]);
    expect(r.job).toMatchObject({ scheduled_on: '2026-12-15', technician_id: 's1', start_time: '09:30', duration_min: 90 });
    // No day: no time either.
    expect(validateJob(form({ scheduledOn: '', startTime: 570 }), 'KWD').job.start_time).toBeNull();
    // Ending after midnight is refused.
    expect(validateJob(form({ startTime: 1380, duration: 120 }), 'KWD').errors.duration).toBe('dispatch.errors.afterMidnight');
    // A technician who is no longer in the list.
    expect(validateJob(form({ technicianId: 'gone' }), 'KWD', [], [{ id: 's1' }]).errors.technicianId).toBe('errors.technicianNotFound');
  });

  it('starts a job from a free slot on the calendar', () => {
    const f = emptyJobForm('2026-12-15', { scheduledOn: '2026-12-20', startTime: 600, technicianId: 's2' });
    expect(f).toMatchObject({ scheduledOn: '2026-12-20', startTime: 600, technicianId: 's2', duration: 60, status: 'scheduled' });
  });

  it('turns a saved job back into the same form values', () => {
    const saved = { source: 'call', service: 'repair', description: 'x', status: 'completed', scheduled_on: '2026-12-10', done_on: '2026-12-11', charge: 50, notes: null, technician_id: 's1', start_time: '14:45:00', duration_min: 75 };
    const parts = [{ id: 'p1', name: 'Gas', quantity: '1.50', unit_cost: '7.777' }];
    const f = jobToForm(saved, parts, 'KWD');
    expect(f.charge).toBe('50.000');
    expect(f.parts[0]).toMatchObject({ name: 'Gas', quantity: '1.5', unitCost: '7.777' });
    const r = validateJob(f, 'KWD');
    expect(r.parts).toEqual([{ name: 'Gas', quantity: '1.5', unit_cost: '7.777' }]);
    expect(r.job.done_on).toBe('2026-12-11');
    expect(r.job.source).toBe('call');
    expect(f).toMatchObject({ technicianId: 's1', startTime: 885, duration: 75 });
    expect(r.job).toMatchObject({ technician_id: 's1', start_time: '14:45', duration_min: 75 });
    // Older jobs with no time or technician.
    const plain = jobToForm({ ...saved, technician_id: null, start_time: null, duration_min: undefined }, [], 'KWD');
    expect(plain).toMatchObject({ technicianId: '', startTime: '', duration: 60 });
  });

  it('needs a source, and accepts the company\'s own sources and services', () => {
    expect(validateJob(form({ source: '' }), 'KWD').errors.source).toBe('errors.required');
    expect(validateJob(form({ source: 'opt-1' }), 'KWD').errors.source).toBe('errors.required');
    const own = [
      { id: 'opt-1', kind: 'lead_source', label: 'Facebook' },
      { id: 'opt-2', kind: 'service', label: 'Duct cleaning' },
    ];
    const r = validateJob(form({ source: 'opt-1', service: 'opt-2' }), 'KWD', own);
    expect(r.job).toMatchObject({ source: 'opt-1', service: 'opt-2' });
    // A source id is not a service
    expect(validateJob(form({ service: 'opt-1' }), 'KWD', own).errors.service).toBe('errors.required');
  });
});

describe('customers', () => {
  it('needs a name; the phone is saved in international format', () => {
    expect(validateCustomer({ name: '', phone: '', phoneCountry: 'KW', area: '', address: '', notes: '' }).errors.name).toBe('errors.required');
    const r = validateCustomer({ name: 'Ali', phone: '5000 0001', phoneCountry: 'KW', area: ' Salmiya ', address: 'Block 10', notes: '' }).row;
    expect(r).toEqual({ name: 'Ali', phone: '+96550000001', phone_country: 'KW', area: 'Salmiya', address: 'Block 10', notes: null });
  });

  it('adds up what a customer spent on completed jobs', () => {
    const jobs = [job({ status: 'completed', charge: 45.5, done_on: '2026-11-02' }), job({ status: 'completed', charge: '20', done_on: '2026-12-01' }), job({ status: 'scheduled', charge: 99 })];
    expect(customerSummary(jobs, 'KWD')).toEqual({ jobs: 3, spent: 65500, lastVisit: '2026-12-01' });
  });
});

describe('job lists', () => {
  const today = '2026-12-15';
  const list = [
    job({ id: 'a', number: 1, status: 'scheduled', scheduled_on: '2026-12-14', customer: { name: 'أحمد', phone: '+96550000001', area: 'Salmiya' } }),
    job({ id: 'b', number: 2, status: 'in_progress', scheduled_on: '2026-12-15', customer: { name: 'Fatima', phone: null, area: 'Hawalli' } }),
    job({ id: 'c', number: 3, status: 'scheduled', scheduled_on: '2026-12-20', customer: { name: 'Noura' } }),
    job({ id: 'd', number: 4, status: 'completed', done_on: '2026-12-10', customer: { name: 'Khalid' } }),
    job({ id: 'e', number: 5, status: 'cancelled', scheduled_on: '2026-12-01', customer: { name: 'Sara' } }),
    job({ id: 'f', number: 6, status: 'scheduled', scheduled_on: null, customer: { name: 'No date' } }),
  ];
  const ids = (r) => r.map((j) => j.id);

  it('filters by tab', () => {
    expect(ids(filterJobs(list, { tab: 'active', today }))).toEqual(['a', 'b', 'c', 'f']);
    expect(ids(filterJobs(list, { tab: 'today', today }))).toEqual(['a', 'b']);
    expect(ids(filterJobs(list, { tab: 'completed', today }))).toEqual(['d']);
    expect(ids(filterJobs(list, { tab: 'all', today }))).toHaveLength(6);
  });

  it('finds a job by number, customer name or phone', () => {
    expect(matchesJob(list[2], 'J-0003')).toBe(true);
    expect(matchesJob(list[2], '3')).toBe(true);
    expect(matchesJob(list[2], 'j3')).toBe(true);
    expect(matchesJob(list[0], 'احمد')).toBe(true);
    expect(matchesJob(list[0], '5000 0001')).toBe(true);
    expect(matchesJob(list[1], 'noura')).toBe(false);
  });

  it('shows the soonest active job first and jobs without a date last', () => {
    expect(ids(sortJobs(filterJobs(list, { tab: 'active', today }), 'active'))).toEqual(['a', 'b', 'c', 'f']);
  });
});

describe('monthly job numbers (company time zone)', () => {
  it('counts from the day the company month starts', () => {
    const jobs = ['2026-11-25', '2026-11-26', '2026-12-25', '2026-12-26'].map((done_on, i) => job({ status: 'completed', done_on, charge: 10 ** i }));
    const revenue = (monthStart, now) => jobStats(jobs, { currency: 'SAR', timeZone: 'Asia/Riyadh', monthStart, now: new Date(now) }).revenue / 100;
    // Start 26: December is 26 November to 25 December.
    expect(revenue(26, '2026-12-22T09:00:00Z')).toBe(10 + 100);
    expect(revenue(26, '2026-11-25T09:00:00Z')).toBe(1);
    // The new month starts at midnight in the company's time zone (21:00 UTC the day before).
    expect(revenue(26, '2026-12-25T20:59:00Z')).toBe(10 + 100);
    expect(revenue(26, '2026-12-25T21:01:00Z')).toBe(1000);
    // Start 1 (or not set): calendar months, as before.
    expect(revenue(1, '2026-12-22T09:00:00Z')).toBe(100 + 1000);
    expect(revenue(undefined, '2026-12-22T09:00:00Z')).toBe(100 + 1000);
  });

  it('counts revenue, parts and profit of jobs completed this month only', () => {
    const jobs = [
      job({ status: 'completed', done_on: '2026-12-01', charge: '45.500', parts_cost: '6.583' }),
      job({ status: 'completed', done_on: '2026-12-31', charge: 20, parts_cost: 0 }),
      job({ status: 'completed', done_on: '2026-11-30', charge: 999, parts_cost: 1 }),
      job({ status: 'cancelled', charge: 500 }),
      job({ status: 'scheduled', scheduled_on: '2026-12-14', charge: 80 }),
      job({ status: 'in_progress', scheduled_on: '2026-12-15' }),
    ];
    const s = jobStats(jobs, { currency: 'KWD', timeZone: 'Asia/Kuwait', now: new Date('2026-12-15T09:00:00Z') });
    expect(s.completedThisMonth).toBe(2);
    expect(s.revenue).toBe(65500);
    expect(s.parts).toBe(6583);
    expect(s.profit).toBe(58917);
    expect(s.margin).toBe(89.9);
    expect(s.active).toBe(2);
    expect(s.today).toBe(2);
    expect(s.late).toBe(1);
  });
});

describe('Done jobs are kept as a record', () => {
  const opts = { currency: 'KWD', timeZone: 'Asia/Kuwait', now: new Date('2026-12-15T09:00:00Z') };
  const today = '2026-12-15';

  it('only jobs that were never Done can be deleted', () => {
    expect(jobCanBeDeleted(job({ status: 'scheduled' }))).toBe(true);
    expect(jobCanBeDeleted(job({ status: 'in_progress' }))).toBe(true);
    expect(jobCanBeDeleted(job({ status: 'cancelled' }))).toBe(true);
    expect(jobCanBeDeleted(job({ status: 'completed', done_on: '2026-12-01' }))).toBe(false);
    expect(jobCanBeDeleted(job({ status: 'cancelled', was_done: true }))).toBe(false);
    expect(jobCanBeDeleted(job({ status: 'scheduled', was_done: true }))).toBe(false);
    expect(jobCanBeDeleted(null)).toBe(false);
  });

  it('a status change remembers that the job was Done', () => {
    const done = withStatus(job({ status: 'scheduled' }), 'completed', today);
    expect(done).toMatchObject({ status: 'completed', done_on: today, was_done: true });
    const undone = withStatus(done, 'cancelled', today);
    expect(undone).toMatchObject({ status: 'cancelled', done_on: null, was_done: true });
    expect(jobCanBeDeleted(undone)).toBe(false);
    // An old Done job (before the database kept the flag) is also remembered.
    expect(withStatus(job({ status: 'completed', done_on: '2026-12-02' }), 'scheduled', today).was_done).toBe(true);
    // A job that was never Done stays deletable after a status change.
    expect(jobCanBeDeleted(withStatus(job({ status: 'scheduled' }), 'cancelled', today))).toBe(true);
  });

  it('cancelling a Done job takes its money out of the month; Done again puts it back', () => {
    const other = job({ id: 'b', status: 'completed', done_on: '2026-12-03', charge: 20, parts_cost: 5 });
    const done = job({ id: 'a', status: 'completed', done_on: '2026-12-10', charge: 100, parts_cost: 30, was_done: true });
    const before = jobStats([done, other], opts);
    expect(before).toMatchObject({ completedThisMonth: 2, revenue: 120000, parts: 35000, profit: 85000 });

    const cancelled = withStatus(done, 'cancelled', today);
    const after = jobStats([cancelled, other], opts);
    expect(after).toMatchObject({ completedThisMonth: 1, revenue: 20000, parts: 5000, profit: 15000 });
    expect(after.count.cancelled).toBe(1); // still listed, under Cancelled

    const doneAgain = withStatus(cancelled, 'completed', today);
    expect(doneAgain.done_on).toBe(today); // counted on the day it is marked Done again
    expect(jobStats([doneAgain, other], opts)).toMatchObject({ completedThisMonth: 2, revenue: 120000, parts: 35000, profit: 85000 });
  });
});

describe('customers and leads together', () => {
  const customers = [
    { id: 'c1', name: 'Ali Hassan', phone: '+96550000001', area: 'Salmiya' },
    { id: 'c2', name: 'Fatima', phone: '+96550000002', area: 'Hawalli' },
    { id: 'c3', name: 'Mohammed Ali', phone: null, area: 'Jabriya' },
  ];

  it('adds up jobs, money and last visit for every customer at once', () => {
    const totals = customerTotals(
      [
        job({ customer_id: 'c1', status: 'completed', done_on: '2026-11-02', charge: '10.250' }),
        job({ customer_id: 'c1', status: 'completed', done_on: '2026-12-01', charge: 5 }),
        job({ customer_id: 'c1', status: 'scheduled', charge: 99 }),
        job({ customer_id: 'c2', status: 'cancelled', charge: 40 }),
      ],
      'KWD',
    );
    expect(totals.get('c1')).toEqual({ jobs: 3, spent: 15250, lastVisit: '2026-12-01', open: 1 });
    expect(totals.get('c2')).toEqual({ jobs: 1, spent: 0, lastVisit: null, open: 0 });
    expect(totals.get('c3')).toBeUndefined();
  });

  it('warns about a phone number saved on another customer', () => {
    expect(findCustomerByPhone(customers, '+96550000002').id).toBe('c2');
    expect(findCustomerByPhone(customers, '+96550000002', 'c2')).toBeNull();
    expect(findCustomerByPhone(customers, null)).toBeNull();
  });

  it('picks customers by name first, then other matches', () => {
    expect(pickCustomers(customers, 'ali').map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(pickCustomers(customers, '50000002').map((c) => c.id)).toEqual(['c2']);
    expect(pickCustomers(customers, '', 2)).toHaveLength(2);
  });

  it('fills a new job from a won lead (same source and service)', () => {
    const lead = { name: 'Mohammed', phone: '+96550012345', phone_country: 'KW', area: 'Salmiya', source: 'instagram', service: 'repair', notes: 'Split AC not cooling' };
    expect(customerFormFromLead(lead)).toMatchObject({ name: 'Mohammed', phone: '+96550012345', phoneCountry: 'KW', area: 'Salmiya', address: '' });
    const f = jobFormFromLead(lead, '2026-12-15');
    expect(f).toMatchObject({ source: 'instagram', service: 'repair', description: 'Split AC not cooling', status: 'scheduled', scheduledOn: '2026-12-15' });
    const saved = validateJob({ ...f, charge: '25' }, 'KWD');
    expect(saved.job.source).toBe('instagram');
    expect(saved.job.charge).toBe('25.000');
  });
});

describe('parts with a selling price (step 13)', () => {
  it("Bilal's example: service 20 + part sold for 100 (cost 50) -> charge 120, profit 70", () => {
    const f = form({ charge: '20', parts: [part({ partId: 'p1', name: 'Compressor', quantity: '1', unitCost: '50', unitPrice: '100' })] });
    const tot = formTotals(f, 'KWD');
    expect(tot).toMatchObject({ service: 20000, partsPrice: 100000, charge: 120000, parts: 50000, profit: 70000 });
    const r = validateJob(f, 'KWD');
    expect(r.job.charge).toBe('120.000');
    expect(r.parts).toEqual([{ name: 'Compressor', quantity: '1', unit_cost: '50.000', unit_price: '100.000', part_id: 'p1' }]);
  });
  it('a part with no price is inside the service charge, and typed parts have no link', () => {
    const r = validateJob(form({ charge: '30', parts: [part({ name: 'Tape', quantity: '2', unitCost: '0.5' })] }), 'KWD');
    expect(r.job.charge).toBe('30.000');
    expect(r.parts[0]).not.toHaveProperty('unit_price');
    expect(r.parts[0]).not.toHaveProperty('part_id');
  });
  it('a bad price is refused', () => {
    const bad = part({ name: 'X', quantity: '1', unitCost: '1', unitPrice: '-2' });
    expect(validateJob(form({ parts: [bad] }), 'KWD').partErrors[bad.key].unitPrice).toBe('errors.invalidAmount');
  });
  it('an invoiced job keeps the invoice amount: parts priced above it are refused', () => {
    const f = form({ charge: '999', parts: [part({ name: 'Compressor', quantity: '1', unitCost: '50', unitPrice: '100' })] });
    expect(formTotals(f, 'KWD', { fixedCharge: 120000 })).toMatchObject({ charge: 120000, service: 20000 });
    expect(validateJob(f, 'KWD', [], [], { fixedCharge: 120000 }).job.charge).toBe('120.000');
    expect(validateJob(f, 'KWD', [], [], { fixedCharge: 80000 }).errors.charge).toBe('jobs.form.partsAboveInvoice');
  });
  it('a saved job opens with its service charge (charge minus parts prices)', () => {
    const j = job({ charge: '120', parts_price: '100', status: 'completed', done_on: '2026-12-10' });
    const f = jobToForm(j, [{ id: 'l', part_id: 'p1', name: 'Compressor', quantity: '1', unit_cost: '50', unit_price: '100' }], 'KWD');
    expect(f.charge).toBe('20.000');
    expect(f.parts[0]).toMatchObject({ partId: 'p1', unitCost: '50.000', unitPrice: '100.000' });
    expect(jobToForm(job({ charge: '100', parts_price: '100' }), [], 'KWD').charge).toBe('');
  });
  it('job money and month numbers carry parts sold', () => {
    expect(jobMoney(job({ charge: '120', parts_cost: '50', parts_price: '100', parts_sold_cost: '50' }), 'KWD')).toMatchObject({
      charge: 120000, parts: 50000, partsPrice: 100000, partsSoldCost: 50000, service: 20000, profit: 70000,
    });
    const now = new Date('2026-12-15T09:00:00Z');
    const s = jobStats([job({ status: 'completed', done_on: '2026-12-10', charge: '120', parts_cost: '50', parts_price: '100', parts_sold_cost: '50' })], { currency: 'KWD', timeZone: 'Asia/Kuwait', now });
    expect(s).toMatchObject({ revenue: 120000, parts: 50000, partsSales: 100000, partsSoldCost: 50000, profit: 70000 });
  });
});
