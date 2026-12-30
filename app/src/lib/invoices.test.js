import { describe, it, expect } from 'vitest';
import {
  activeInvoice,
  basisToString,
  daysBetween,
  defaultLineText,
  emptyPaymentForm,
  exactMinor,
  filterInvoices,
  formTotals,
  formatAmount,
  invoiceFormFromJob,
  manualPartsMoney,
  formPartsCost,
  invoiceMoney,
  invoiceNumber,
  invoiceStats,
  invoiceToForm,
  isTaxInvoice,
  jobsToInvoice,
  matchesInvoice,
  paymentState,
  settingsToForm,
  sortInvoices,
  validateInvoice,
  validatePayment,
  validateSettings,
  vatBasis,
  vatOf,
  whatsappShare,
  withPayments,
} from './invoices.js';

const TODAY = '2026-12-18';
const inv = (o = {}) => ({
  id: 'i1',
  number: 1,
  status: 'issued',
  issued_on: '2026-12-10',
  due_on: '2026-12-20',
  bill_name: 'Ali Hassan',
  bill_phone: '+96550000001',
  subtotal: 25,
  vat_rate: 0,
  vat_amount: 0,
  total: 25,
  paid_amount: 0,
  job: { id: 'j1', number: 5 },
  payments: [],
  ...o,
});
const line = (o) => ({ key: Math.random().toString(36), description: 'Repair', quantity: '1', unitPrice: '', ...o });
const form = (o = {}) => ({ billName: 'Ali', billAddress: '', issuedOn: TODAY, dueOn: TODAY, notes: '', lines: [line({ unitPrice: '25' })], ...o });

describe('invoice numbers and amounts', () => {
  it('shows INV-0001 style numbers', () => {
    expect(invoiceNumber(1)).toBe('INV-0001');
    expect(invoiceNumber(12345)).toBe('INV-12345');
  });
  it('refuses more decimals than the currency has instead of rounding them away', () => {
    expect(exactMinor('1.234', 'KWD')).toBe(1234);
    expect(exactMinor('1.2345', 'KWD')).toBeNull();
    expect(exactMinor('1.23', 'AED')).toBe(123);
    expect(exactMinor('1.234', 'AED')).toBeNull();
    expect(exactMinor('١٢٫٥', 'KWD')).toBe(12500);
    expect(exactMinor('1,250.5', 'KWD')).toBe(1250500);
    expect(exactMinor('-5', 'KWD')).toBeNull();
    expect(exactMinor('abc', 'KWD')).toBeNull();
    expect(exactMinor('.', 'KWD')).toBeNull();
  });
  it('reads VAT rates from 0 to 50 with up to 2 decimals', () => {
    expect(vatBasis('5')).toBe(500);
    expect(vatBasis('15')).toBe(1500);
    expect(vatBasis('7.5')).toBe(750);
    expect(vatBasis('5%')).toBe(500);
    expect(vatBasis('')).toBe(0);
    expect(vatBasis(0)).toBe(0);
    expect(vatBasis('5.00')).toBe(500); // how the database sends it back
    expect(vatBasis(15)).toBe(1500);
    expect(vatBasis('51')).toBeNull();
    expect(vatBasis('5.555')).toBeNull();
    expect(vatBasis('-5')).toBeNull();
    expect(basisToString(500)).toBe('5');
    expect(basisToString(750)).toBe('7.5');
    expect(basisToString(1525)).toBe('15.25');
  });
  it('rounds VAT half away from zero, exactly like the database', () => {
    expect(vatOf(10010, 500)).toBe(501); // 10.010 KWD x 5% = 0.5005 -> 0.501
    expect(vatOf(10000, 500)).toBe(500);
    expect(vatOf(3, 1500)).toBe(0); // 0.003 x 15% = 0.00045 -> 0.000
    expect(vatOf(10, 1500)).toBe(2); // 0.0015 -> 0.002
    expect(vatOf(9999, 0)).toBe(0);
    expect(vatOf(123456789012, 1500)).toBe(18518518352); // big amounts stay exact (BigInt)
  });
  it('adds up lines while typing: 20 + 2.5 x 1.333 = 23.333', () => {
    const t = formTotals(form({ lines: [line({ unitPrice: '20' }), line({ quantity: '2.5', unitPrice: '1.333' }), line({ quantity: 'x', unitPrice: '9' })] }), 'KWD');
    expect(t.lines).toEqual([20000, 3333, 0]);
    expect(t).toMatchObject({ subtotal: 23333, vat: 0, total: 23333 });
    const v = formTotals(form({ lines: [line({ unitPrice: '100' })] }), 'AED', 500);
    expect(v).toMatchObject({ subtotal: 10000, vat: 500, total: 10500 });
  });
  it('days between two days', () => {
    expect(daysBetween('2026-12-18', '2026-12-25')).toBe(7);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-12-18', '2026-12-10')).toBe(-8);
  });
});

describe('new invoice from a Done job', () => {
  const t = (k, v) => `${k}:${v?.number ?? ''}`;
  const job = { id: 'j5', number: 5, status: 'completed', charge: 25.5, description: ' 2 split units \n not cooling ', customer: { name: 'Ali Hassan', area: 'Salmiya', address: 'Block 10' } };
  it('starts with one line for the job charge, the customer and the due day', () => {
    const f = invoiceFormFromJob(job, { today: TODAY, currency: 'KWD', paymentDays: 7, lineText: defaultLineText(job, 'Repair', t) });
    expect(f).toMatchObject({ billName: 'Ali Hassan', billAddress: 'Salmiya, Block 10', issuedOn: TODAY, dueOn: '2026-12-25', notes: '' });
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0]).toMatchObject({ description: 'Repair: 2 split units not cooling', quantity: '1', unitPrice: '25.500' });
    expect(formTotals(f, 'KWD').subtotal).toBe(25500);
  });
  it('a job with no service or text still gets a clear line', () => {
    expect(defaultLineText({ number: 7, description: '' }, null, t)).toBe('invoices.form.defaultLine:J-0007');
    expect(defaultLineText({ number: 7, description: null }, 'Cleaning', t)).toBe('Cleaning');
  });
  it('a job with no charge starts with an empty price, and bad payment days mean "on receipt"', () => {
    const f = invoiceFormFromJob({ ...job, charge: 0, customer: null }, { today: TODAY, currency: 'KWD', paymentDays: -3, lineText: 'X' });
    expect(f.lines[0].unitPrice).toBe('');
    expect(f.billName).toBe('');
    expect(f.dueOn).toBe(TODAY);
  });
  it('a saved invoice turns back into the same form values', () => {
    const f = invoiceToForm(inv({ bill_address: 'Salmiya', notes: 'Thanks' }), [{ id: 'l1', description: 'Gas', quantity: 2.5, unit_price: 1.333 }], 'KWD');
    expect(f).toMatchObject({ billName: 'Ali Hassan', billAddress: 'Salmiya', issuedOn: '2026-12-10', dueOn: '2026-12-20', notes: 'Thanks' });
    expect(f.lines[0]).toEqual({ key: 'l1', description: 'Gas', quantity: '2.5', unitPrice: '1.333', partId: '', unitCost: null });
  });
});

describe('checking the invoice form', () => {
  it('gives exactly what save_invoice needs', () => {
    const r = validateInvoice(form({ billName: '  Ali  ', billAddress: ' Salmiya ', notes: ' Thanks ', lines: [line({ description: ' Repair ', quantity: '2', unitPrice: '12.5' }), line({ description: '' })] }), 'KWD', { today: TODAY });
    expect(r.invoice).toEqual({ bill_name: 'Ali', bill_address: 'Salmiya', issued_on: TODAY, due_on: TODAY, notes: 'Thanks' });
    expect(r.lines).toEqual([{ description: 'Repair', quantity: '2', unit_price: '12.500' }]);
    expect(r.subtotal).toBe(25000);
  });
  it('skips untouched empty lines but explains half-filled ones', () => {
    const blank = line({ description: '', quantity: '1', unitPrice: '' });
    const half = line({ key: 'h', description: '', unitPrice: '5' });
    const r = validateInvoice(form({ lines: [line({ unitPrice: '5' }), blank, half] }), 'KWD', { today: TODAY });
    expect(r.lineErrors).toEqual({ h: { description: 'invoices.form.lineNeedsText' } });
  });
  it('needs a name, a line and an amount above zero', () => {
    expect(validateInvoice(form({ billName: ' ' }), 'KWD', { today: TODAY }).errors.billName).toBe('errors.required');
    expect(validateInvoice(form({ lines: [] }), 'KWD', { today: TODAY }).errors.lines).toBe('invoices.form.needsLine');
    expect(validateInvoice(form({ lines: [line({ unitPrice: '0' })] }), 'KWD', { today: TODAY }).errors.lines).toBe('invoices.form.needsAmount');
    const many = Array.from({ length: 51 }, () => line({ unitPrice: '1' }));
    expect(validateInvoice(form({ lines: many }), 'KWD', { today: TODAY }).errors.lines).toBe('invoices.form.tooManyLines');
  });
  it('refuses bad amounts and quantities instead of guessing', () => {
    const r = validateInvoice(form({ lines: [line({ key: 'a', unitPrice: '1.2345' }), line({ key: 'b', quantity: '1.255', unitPrice: '1' }), line({ key: 'c', unitPrice: '-2' })] }), 'KWD', {
      today: TODAY,
    });
    expect(r.lineErrors.a.unitPrice).toBe('errors.invalidAmount');
    expect(r.lineErrors.b.quantity).toBe('errors.invalidQuantity');
    expect(r.lineErrors.c.unitPrice).toBe('errors.invalidAmount');
  });
  it('dates: issued today or before, due on the issue day or later', () => {
    expect(validateInvoice(form({ issuedOn: '2026-12-19', dueOn: '2026-12-19' }), 'KWD', { today: TODAY }).errors.issuedOn).toBe('invoices.form.issuedInFuture');
    expect(validateInvoice(form({ issuedOn: '2026-12-18', dueOn: '2026-12-17' }), 'KWD', { today: TODAY }).errors.dueOn).toBe('invoices.form.dueBeforeIssue');
    expect(validateInvoice(form({ issuedOn: '', dueOn: TODAY }), 'KWD', { today: TODAY }).errors.issuedOn).toBe('errors.invalidDate');
    expect(validateInvoice(form({ issuedOn: '2026-12-01', dueOn: '2027-01-30' }), 'KWD', { today: TODAY }).errors).toBeUndefined();
  });
});

describe('payment status', () => {
  it('unpaid, partial, overdue, paid and void', () => {
    expect(paymentState(inv(), TODAY, 'KWD')).toBe('unpaid');
    expect(paymentState(inv({ paid_amount: 10 }), TODAY, 'KWD')).toBe('partial');
    expect(paymentState(inv({ due_on: '2026-12-17' }), TODAY, 'KWD')).toBe('overdue');
    expect(paymentState(inv({ due_on: '2026-12-17', paid_amount: 10 }), TODAY, 'KWD')).toBe('overdue');
    expect(paymentState(inv({ due_on: TODAY }), TODAY, 'KWD')).toBe('unpaid'); // due today is not late yet
    expect(paymentState(inv({ paid_amount: 25, due_on: '2026-01-01' }), TODAY, 'KWD')).toBe('paid');
    expect(paymentState(inv({ status: 'void', due_on: '2026-01-01' }), TODAY, 'KWD')).toBe('void');
  });
  it('balance is total minus paid, and nothing for a void invoice', () => {
    expect(invoiceMoney(inv({ subtotal: 20, vat_rate: 5, vat_amount: 1, total: 21, paid_amount: 5.5 }), 'KWD')).toEqual({ subtotal: 20000, vat: 1000, total: 21000, paid: 5500, balance: 15500 });
    expect(invoiceMoney(inv({ status: 'void' }), 'KWD').balance).toBe(0);
  });
  it('the active invoice of a job ignores voided ones', () => {
    expect(activeInvoice({ invoices: [{ id: 'a', status: 'void' }, { id: 'b', status: 'issued' }] }).id).toBe('b');
    expect(activeInvoice({ invoices: [{ id: 'a', status: 'void' }] })).toBeNull();
    expect(activeInvoice({})).toBeNull();
  });
  it('lists Done jobs without an active invoice, oldest first', () => {
    const jobs = [
      { id: 'a', number: 3, status: 'completed', done_on: '2026-12-15', invoices: [] },
      { id: 'b', number: 1, status: 'completed', done_on: '2026-12-15', invoices: [{ status: 'void' }] },
      { id: 'c', number: 2, status: 'completed', done_on: '2026-12-10', invoices: [{ status: 'issued' }] },
      { id: 'd', number: 4, status: 'scheduled', done_on: null, invoices: [] },
      { id: 'e', number: 5, status: 'completed', done_on: '2026-12-01' },
    ];
    expect(jobsToInvoice(jobs).map((j) => j.id)).toEqual(['e', 'b', 'a']);
  });
  it('after a payment the invoice shows the new paid amount at once', () => {
    expect(withPayments(inv(), [{ amount: 10 }, { amount: '2.5' }], 'KWD').paid_amount).toBe('12.500');
  });
});

describe('finding and listing invoices', () => {
  const list = [
    inv({ id: 'a', number: 1, due_on: '2026-12-01', issued_on: '2026-11-25' }), // overdue
    inv({ id: 'b', number: 2, paid_amount: 25, issued_on: '2026-12-12' }), // paid
    inv({ id: 'c', number: 3, status: 'void', issued_on: '2026-12-13' }),
    inv({ id: 'd', number: 4, paid_amount: 5, due_on: '2026-12-25', issued_on: '2026-12-14', bill_name: 'Hotel Marina', bill_phone: null, job: { number: 9 } }), // partial
    inv({ id: 'e', number: 5, due_on: '2026-12-19', issued_on: '2026-12-15' }), // unpaid
  ];
  const ids = (rows) => rows.map((r) => r.id);
  it('tabs', () => {
    const f = (tab) => ids(filterInvoices(list, { tab, today: TODAY, currency: 'KWD' }));
    expect(f('unpaid')).toEqual(['a', 'd', 'e']);
    expect(f('overdue')).toEqual(['a']);
    expect(f('paid')).toEqual(['b']);
    expect(f('void')).toEqual(['c']);
    expect(f('all')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('search by invoice number, job number, name or phone (Arabic digits too)', () => {
    expect(matchesInvoice(list[3], 'INV-0004')).toBe(true);
    expect(matchesInvoice(list[3], 'inv 4')).toBe(true);
    expect(matchesInvoice(list[3], '4')).toBe(true);
    expect(matchesInvoice(list[3], '٤')).toBe(true);
    expect(matchesInvoice(list[3], 'J-0009')).toBe(true);
    expect(matchesInvoice(list[3], 'J-0005')).toBe(false);
    expect(matchesInvoice(list[3], 'marina')).toBe(true);
    expect(matchesInvoice(list[0], '50000001')).toBe(true);
    expect(matchesInvoice(list[0], '٥٠٠٠٠٠٠١')).toBe(true);
    expect(matchesInvoice(list[0], '12')).toBe(false);
  });
  it('money owed: due first at the top; others newest first', () => {
    expect(ids(sortInvoices(filterInvoices(list, { tab: 'unpaid', today: TODAY, currency: 'KWD' }), 'unpaid'))).toEqual(['a', 'e', 'd']);
    expect(ids(sortInvoices(list, 'all'))).toEqual(['e', 'd', 'c', 'b', 'a']);
  });
  it('stats: unpaid and overdue balances, and money collected this month', () => {
    const withPay = [
      ...list.slice(0, 4),
      inv({ id: 'e', number: 5, paid_amount: 7.25, payments: [{ amount: 5, paid_on: '2026-12-02' }, { amount: 2.25, paid_on: '2026-11-30' }] }),
      inv({ id: 'f', number: 6, paid_amount: 25, payments: [{ amount: 25, paid_on: '2026-12-18' }] }),
    ];
    const s = invoiceStats(withPay, { currency: 'KWD', today: TODAY, first: '2026-12-01', last: '2026-12-31' });
    expect(s.unpaidCount).toBe(3);
    expect(s.unpaid).toBe(25000 + 20000 + 17750);
    expect(s.overdueCount).toBe(1);
    expect(s.overdue).toBe(25000);
    expect(s.collected).toBe(30000); // the 30 Nov payment belongs to November
    expect(s.collectedCount).toBe(2);
    expect(s.count).toEqual({ unpaid: 3, overdue: 1, paid: 2, void: 1 });
  });
});

describe('payments', () => {
  it('starts with the whole balance, today, cash', () => {
    expect(emptyPaymentForm(15500, 'KWD', TODAY)).toEqual({ amount: '15.500', paidOn: TODAY, method: 'cash', reference: '' });
    expect(emptyPaymentForm(0, 'KWD', TODAY).amount).toBe('');
  });
  it('can not be more than what is still owed, or in the future', () => {
    const ok = validatePayment({ amount: '15.5', paidOn: TODAY, method: 'card', reference: ' KNET 123 ' }, { balance: 15500, currency: 'KWD', today: TODAY });
    expect(ok.row).toEqual({ amount: '15.500', paid_on: TODAY, method: 'card', reference: 'KNET 123' });
    const v = (amount, paidOn = TODAY) => validatePayment({ amount, paidOn, method: 'cash', reference: '' }, { balance: 15500, currency: 'KWD', today: TODAY }).errors;
    expect(v('15.501').amount).toBe('invoices.payment.tooMuch');
    expect(v('0').amount).toBe('errors.invalidAmount');
    expect(v('').amount).toBe('errors.required');
    expect(v('1.0001').amount).toBe('errors.invalidAmount');
    expect(v('5', '2026-12-19').paidOn).toBe('invoices.payment.inFuture');
    expect(validatePayment({ amount: '5', paidOn: TODAY, method: 'gold', reference: '' }, { balance: 15500, currency: 'KWD', today: TODAY }).errors.method).toBe('errors.required');
  });
});

describe('company invoice details', () => {
  it('round trip, with VAT as typed', () => {
    const f = settingsToForm({ vat_rate: '5.00', vat_number: 'TRN1', invoice_address: 'Kuwait City', payment_days: 7 });
    expect(f).toMatchObject({ vatRate: '5', vatNumber: 'TRN1', address: 'Kuwait City', paymentDays: '7', phone: '', email: '', footer: '' });
    expect(settingsToForm({ vat_rate: 0 }).vatRate).toBe('');
    const r = validateSettings({ ...f, email: ' billing@example.com ', footer: ' Bank: NBK ' });
    expect(r.row).toEqual({ vat_rate: '5', vat_number: 'TRN1', invoice_address: 'Kuwait City', invoice_phone: null, invoice_email: 'billing@example.com', payment_days: 7, invoice_footer: 'Bank: NBK' });
    expect(validateSettings({ ...f, vatRate: '' }).row.vat_rate).toBe('0');
  });
  it('refuses wrong values', () => {
    const f = settingsToForm({});
    expect(validateSettings({ ...f, vatRate: '60' }).errors.vatRate).toBe('invoices.settings.vatInvalid');
    expect(validateSettings({ ...f, paymentDays: '400' }).errors.paymentDays).toBe('invoices.settings.daysInvalid');
    expect(validateSettings({ ...f, paymentDays: '-1' }).errors.paymentDays).toBe('invoices.settings.daysInvalid');
    expect(validateSettings({ ...f, email: 'nope' }).errors.email).toBe('errors.invalidEmail');
  });
});

describe('printing and sharing', () => {
  it('a tax invoice has VAT or a VAT number', () => {
    expect(isTaxInvoice(inv())).toBe(false);
    expect(isTaxInvoice(inv({ vat_rate: '5.00' }))).toBe(true);
    expect(isTaxInvoice(inv({ seller: { vat_number: '123' } }))).toBe(true);
  });
  it('plain amounts with the right decimals, Latin digits in Arabic', () => {
    expect(formatAmount(1250500, 'KWD', 'en')).toBe('1,250.500');
    expect(formatAmount(1250500, 'KWD', 'ar')).toMatch(/1.250.500/);
    expect(formatAmount(1250500, 'KWD', 'ar')).not.toMatch(/[٠-٩]/);
    expect(formatAmount(1050, 'AED', 'en')).toBe('10.50');
  });
  it('WhatsApp link with the message', () => {
    expect(whatsappShare('+96550000001', 'Hi & thanks')).toBe('https://wa.me/96550000001?text=Hi%20%26%20thanks');
    expect(whatsappShare(null, 'Hi')).toBe('https://wa.me/?text=Hi');
  });
});

describe('invoices without a job', () => {
  it('blank form: today, due after the usual days, one empty line', async () => {
    const { emptyInvoiceForm } = await import('./invoices.js');
    const f = emptyInvoiceForm({ today: '2026-12-20', paymentDays: 15 });
    expect(f.issuedOn).toBe('2026-12-20');
    expect(f.dueOn).toBe('2027-01-04');
    expect(f.lines).toHaveLength(1);
    expect(f.billName).toBe('');
    expect(emptyInvoiceForm({ today: '2026-12-20', paymentDays: -3 }).dueOn).toBe('2026-12-20');
  });
  it('bill-to address from the customer', async () => {
    const { billAddressOf } = await import('./invoices.js');
    expect(billAddressOf({ area: 'Salmiya', address: 'Block 10' })).toBe('Salmiya, Block 10');
    expect(billAddressOf({ area: null, address: null })).toBe('');
    expect(billAddressOf(null)).toBe('');
  });
  it("finds the customer's Done jobs not billed yet", async () => {
    const { unbilledJobsOf } = await import('./invoices.js');
    const waiting = [{ id: 'j1', customer_id: 'k1' }, { id: 'j2', customer_id: 'k2' }];
    expect(unbilledJobsOf('k1', waiting).map((j) => j.id)).toEqual(['j1']);
    expect(unbilledJobsOf(null, waiting)).toEqual([]);
  });
  it('manual revenue: before VAT, by invoice date, no job invoices, no void', async () => {
    const { manualRevenue } = await import('./invoices.js');
    const rows = [
      { job_id: null, status: 'issued', issued_on: '2026-12-01', subtotal: '10.500' },
      { job_id: null, status: 'issued', issued_on: '2026-12-31', subtotal: '0.250' },
      { job_id: null, status: 'issued', issued_on: '2026-11-30', subtotal: '99' }, // last month
      { job_id: null, status: 'void', issued_on: '2026-12-05', subtotal: '50' }, // void
      { job_id: 'j1', status: 'issued', issued_on: '2026-12-05', subtotal: '70' }, // counted with its job
    ];
    expect(manualRevenue(rows, { currency: 'KWD', first: '2026-12-01', last: '2026-12-31' })).toBe(10750);
    expect(manualRevenue([], { currency: 'AED', first: '2026-12-01', last: '2026-12-31' })).toBe(0);
  });
});

describe('count in profit (invoices without a job)', () => {
  it('a manual invoice set not to count adds nothing to revenue', async () => {
    const { manualRevenue } = await import('./invoices.js');
    const rows = [
      { job_id: null, status: 'issued', issued_on: '2026-12-02', subtotal: '10', counts_in_profit: true },
      { job_id: null, status: 'issued', issued_on: '2026-12-03', subtotal: '5', counts_in_profit: false },
    ];
    expect(manualRevenue(rows, { currency: 'KWD', first: '2026-12-01', last: '2026-12-31' })).toBe(10000);
  });
  it('the choice goes to the form and back; job invoices have no choice', async () => {
    const { invoiceToForm, emptyInvoiceForm, validateInvoice } = await import('./invoices.js');
    const base = { bill_name: 'A', issued_on: '2026-12-01', due_on: '2026-12-01', notes: null, bill_address: null };
    expect(invoiceToForm({ ...base, job_id: null, counts_in_profit: false }, [], 'KWD').countsInProfit).toBe(false);
    expect(invoiceToForm({ ...base, job_id: 'j1', counts_in_profit: true }, [], 'KWD').countsInProfit).toBeUndefined();
    const f = { ...emptyInvoiceForm({ today: '2026-12-20' }), billName: 'A', countsInProfit: false };
    f.lines = [{ key: 'x', description: 'Part', quantity: '1', unitPrice: '2' }];
    expect(validateInvoice(f, 'KWD', { today: '2026-12-20' }).invoice.counts_in_profit).toBe(false);
    const g = { ...f };
    delete g.countsInProfit;
    expect('counts_in_profit' in validateInvoice(g, 'KWD', { today: '2026-12-20' }).invoice).toBe(false);
  });
});

describe('parts on invoices (step 13)', () => {
  it('a job invoice is split into service + priced parts when they add up', () => {
    const j = { id: 'j', number: 3, charge: '120', customer: { name: 'Ali' } };
    const parts = [
      { name: 'Compressor', quantity: '1', unit_price: '100', price_total: '100' },
      { name: 'Tape', quantity: '2', unit_price: null, price_total: '0' },
    ];
    const f = invoiceFormFromJob(j, { today: TODAY, currency: 'KWD', lineText: 'Repair', parts });
    expect(f.lines.map((l) => [l.description, l.quantity, l.unitPrice, l.partId])).toEqual([
      ['Repair', '1', '20.000', ''],
      ['Compressor', '1', '100.000', ''],
    ]);
  });
  it('no split when parts cost more than the charge, or nothing has a price', () => {
    const j = { id: 'j', number: 3, charge: '50', customer: {} };
    const over = invoiceFormFromJob(j, { today: TODAY, currency: 'KWD', lineText: 'Repair', parts: [{ name: 'X', quantity: '1', unit_price: '60', price_total: '60' }] });
    expect(over.lines).toHaveLength(1);
    expect(over.lines[0].unitPrice).toBe('50.000');
    const none = invoiceFormFromJob(j, { today: TODAY, currency: 'KWD', lineText: 'Repair', parts: [{ name: 'X', quantity: '1', unit_price: null, price_total: '0' }] });
    expect(none.lines).toHaveLength(1);
  });
  it('parts all priced: only part lines (no service line of 0)', () => {
    const j = { id: 'j', number: 3, charge: '100', customer: {} };
    const f = invoiceFormFromJob(j, { today: TODAY, currency: 'KWD', lineText: 'Repair', parts: [{ name: 'Compressor', quantity: '1', unit_price: '100', price_total: '100' }] });
    expect(f.lines.map((l) => l.description)).toEqual(['Compressor']);
  });
  it('parts money of invoices without a job counts issued, in-profit ones of the month only', () => {
    const inv = (o) => ({ job_id: null, status: 'issued', counts_in_profit: true, issued_on: '2026-12-05', parts_sales: '200', parts_cost: '100', ...o });
    const list = [inv(), inv({ status: 'void' }), inv({ job_id: 'j' }), inv({ counts_in_profit: false }), inv({ issued_on: '2026-11-30' })];
    expect(manualPartsMoney(list, { currency: 'KWD', first: '2026-12-01', last: '2026-12-31' })).toEqual({ sales: 200000, cost: 100000 });
  });
  it('cost and profit of parts while typing a manual invoice (a saved line keeps its cost)', () => {
    const catalog = new Map([['p1', { id: 'p1', unit_cost: '50' }]]);
    const f = { lines: [
      { key: 'a', partId: 'p1', unitCost: null, quantity: '2', unitPrice: '100' },
      { key: 'b', partId: 'p1', unitCost: '40', quantity: '1', unitPrice: '100' },
      { key: 'c', partId: '', unitCost: null, quantity: '1', unitPrice: '5' },
    ] };
    expect(formPartsCost(f, catalog, 'KWD')).toEqual({ cost: 140000, sales: 300000, profit: 160000 });
  });
});
