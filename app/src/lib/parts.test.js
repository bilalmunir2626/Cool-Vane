import { describe, it, expect } from 'vitest';
import {
  UNITS,
  emptyPartForm,
  emptyStockForm,
  filterParts,
  findSameCode,
  findSameName,
  formatQty,
  partHistory,
  partNumbers,
  partStats,
  partToForm,
  partsMoney,
  pickParts,
  qtyFromDb,
  qtyToString,
  sortParts,
  stockOutCost,
  stockPreview,
  stockState,
  tabCounts,
  toCount,
  validatePart,
  validateStock,
} from './parts.js';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';

const p = (over = {}) => ({
  id: Math.random().toString(36).slice(2),
  name: 'Capacitor 35uF',
  code: null,
  unit: 'piece',
  unit_cost: 4,
  sell_price: 5,
  track_stock: true,
  low_at: null,
  active: true,
  in_stock: 10,
  reserved: 0,
  ...over,
});
const partForm = (over = {}) => ({ ...emptyPartForm(), name: 'Fan motor', unitCost: '12.5', ...over });
const stockForm = (mode, over = {}) => ({ ...emptyStockForm(mode, p(), 'KWD', '2026-12-20'), ...over });

describe('quantities', () => {
  it('reads quantities from the database in hundredths, below zero too', () => {
    expect(qtyFromDb('2.50')).toBe(250);
    expect(qtyFromDb(3)).toBe(300);
    expect(qtyFromDb('-2.5')).toBe(-250);
    expect(qtyFromDb('0.005')).toBe(1); // rounds half up
    expect(qtyFromDb(null)).toBe(0);
    expect(qtyFromDb('')).toBe(0);
    expect(qtyFromDb('-0')).toBe(0);
  });
  it('a count may be zero, a bad one is refused', () => {
    expect(toCount('0')).toBe(0);
    expect(toCount('12.5')).toBe(1250);
    expect(toCount('٣')).toBe(300); // Arabic digits
    expect(toCount('1,250')).toBe(125000);
    expect(toCount('1.234')).toBeNull();
    expect(toCount('-1')).toBeNull();
    expect(toCount('')).toBeNull();
    expect(toCount('abc')).toBeNull();
    expect(toCount('1000000')).toBeNull(); // over 999,999.99
  });
  it('writes and shows quantities', () => {
    expect(qtyToString(-250)).toBe('-2.5');
    expect(qtyToString(300)).toBe('3');
    expect(formatQty(125000)).toBe('1,250');
    expect(formatQty(125050, 'ar')).toBe('1,250.5'); // Latin digits in Arabic
  });
});

describe('stock and money of a part', () => {
  it('works out value at cost, markup and what is free to use', () => {
    const n = partNumbers(p({ in_stock: 10, reserved: 3, unit_cost: '4.250', sell_price: '6.000' }), 'KWD');
    expect(n).toMatchObject({ inStock: 1000, reserved: 300, available: 700, cost: 4250, sell: 6000, value: 42500 });
    expect(n.markup).toBe(41.2);
  });
  it('no value for parts not counted or below zero, no markup without a price', () => {
    expect(partNumbers(p({ track_stock: false }), 'KWD').value).toBe(0);
    expect(partNumbers(p({ in_stock: -2 }), 'KWD').value).toBe(0);
    expect(partNumbers(p({ sell_price: null }), 'KWD')).toMatchObject({ sell: null, markup: null });
    expect(partNumbers(p({ unit_cost: 0 }), 'KWD').markup).toBeNull();
  });
  it('value of a part counted in hundredths rounds like the database', () => {
    // 2.5 m at 1.333 = 3.3325 -> 3.333
    expect(partNumbers(p({ in_stock: '2.5', unit_cost: '1.333' }), 'KWD').value).toBe(3333);
  });
  it('tells ok, low, out and not counted apart', () => {
    expect(stockState(p())).toBe('ok');
    expect(stockState(p({ low_at: 10 }))).toBe('low');
    expect(stockState(p({ low_at: 9 }))).toBe('ok');
    expect(stockState(p({ in_stock: 0 }))).toBe('out');
    expect(stockState(p({ in_stock: -1, low_at: 5 }))).toBe('out');
    expect(stockState(p({ track_stock: false, in_stock: 0 }))).toBe('untracked');
  });
  it('page numbers count active parts only', () => {
    const list = [p({ in_stock: 2, unit_cost: 5 }), p({ in_stock: 0 }), p({ in_stock: 1, low_at: 2 }), p({ active: false, in_stock: 100 })];
    expect(partStats(list, 'KWD')).toEqual({ count: 3, value: 14000, low: 1, out: 1, archived: 1 });
  });
});

describe('finding parts', () => {
  const list = [
    p({ id: 'a', name: 'Copper pipe 1/4', code: 'CP-14', in_stock: 0 }),
    p({ id: 'b', name: 'Capacitor 35uF', code: 'CAP-35', low_at: 20 }),
    p({ id: 'c', name: 'Gas R410A', active: false }),
    p({ id: 'd', name: 'Pipe insulation' }),
  ];
  it('tabs and search', () => {
    expect(filterParts(list).map((x) => x.id)).toEqual(['a', 'b', 'd']);
    expect(filterParts(list, { tab: 'low' }).map((x) => x.id)).toEqual(['a', 'b']);
    expect(filterParts(list, { tab: 'archived' }).map((x) => x.id)).toEqual(['c']);
    expect(filterParts(list, { query: 'cap-35' }).map((x) => x.id)).toEqual(['b']);
    expect(tabCounts(list)).toEqual({ all: 3, low: 2, archived: 1 });
  });
  it('sorts by name, lowest stock (not counted last) and value', () => {
    const items = [p({ id: 'x', name: 'B', in_stock: 5 }), p({ id: 'y', name: 'A', in_stock: 1, track_stock: false }), p({ id: 'z', name: 'C', in_stock: 2, unit_cost: 50 })];
    expect(sortParts(items, 'name', 'KWD').map((x) => x.id)).toEqual(['y', 'x', 'z']);
    expect(sortParts(items, 'stock', 'KWD').map((x) => x.id)).toEqual(['z', 'x', 'y']);
    expect(sortParts(items, 'value', 'KWD').map((x) => x.id)).toEqual(['z', 'x', 'y']);
  });
  it('offers active parts while typing, names starting with the text first', () => {
    expect(pickParts(list, 'pipe').map((x) => x.id)).toEqual(['d', 'a']);
    expect(pickParts(list, 'gas')).toEqual([]); // archived
    expect(pickParts(list, '')).toEqual([]);
  });
  it('catches the same name or code typed differently', () => {
    expect(findSameName(list, '  capacitor 35UF ')?.id).toBe('b');
    expect(findSameName(list, 'Capacitor 35uF', 'b')).toBeNull();
    expect(findSameCode(list, 'cp-14')?.id).toBe('a');
    expect(findSameCode(list, '')).toBeNull();
  });
});

describe('part form', () => {
  it('saves a new part with its starting stock', () => {
    const r = validatePart(partForm({ code: ' FM-1 ', sellPrice: '20', opening: '3', lowAt: '1', unit: 'set' }), 'KWD');
    expect(r.part).toEqual({ name: 'Fan motor', code: 'FM-1', unit: 'set', unit_cost: '12.500', sell_price: '20.000', track_stock: true, low_at: '1', notes: null });
    expect(r.opening).toBe('3');
  });
  it('the cost is needed (0 is fine); the selling price is not', () => {
    expect(validatePart(partForm({ unitCost: '' }), 'KWD').errors.unitCost).toBe('errors.required');
    expect(validatePart(partForm({ unitCost: '0' }), 'KWD').part.unit_cost).toBe('0.000');
    expect(validatePart(partForm(), 'KWD').part.sell_price).toBeNull();
  });
  it('refuses bad amounts, too many decimals and duplicates', () => {
    expect(validatePart(partForm({ unitCost: '1.2345' }), 'KWD').errors.unitCost).toBe('errors.invalidAmount');
    expect(validatePart(partForm({ unitCost: '1.234' }), 'SAR').errors.unitCost).toBe('errors.invalidAmount');
    expect(validatePart(partForm({ sellPrice: '-1' }), 'KWD').errors.sellPrice).toBe('errors.invalidAmount');
    expect(validatePart(partForm({ opening: '1.234' }), 'KWD').errors.opening).toBe('errors.invalidQuantity');
    const list = [p({ id: 'f', name: 'fan MOTOR', code: 'FM-1' })];
    expect(validatePart(partForm(), 'KWD', list).errors.name).toBe('errors.duplicateName');
    expect(validatePart(partForm({ name: 'Other', code: 'fm-1' }), 'KWD', list).errors.code).toBe('parts.form.sameCode');
    expect(validatePart(partForm(), 'KWD', list, 'f').part).toBeTruthy(); // editing itself
  });
  it('no starting stock when editing, or when stock is not counted', () => {
    expect(validatePart(partForm({ opening: '5' }), 'KWD', [], 'f').opening).toBeNull();
    const r = validatePart(partForm({ opening: '5', lowAt: '2', trackStock: false }), 'KWD');
    expect(r.opening).toBeNull();
    expect(r.part.low_at).toBeNull();
  });
  it('a saved part back into the form', () => {
    expect(partToForm(p({ unit_cost: '4.5', sell_price: null, low_at: '2.50', code: 'C1' }), 'KWD')).toMatchObject({ unitCost: '4.500', sellPrice: '', lowAt: '2.5', code: 'C1', opening: '' });
  });
});

describe('stock pop-up', () => {
  it('adding stock fills the price with the part cost', () => {
    expect(emptyStockForm('in', p({ unit_cost: 4 }), 'KWD', '2026-12-20').unitCost).toBe('4.000');
    expect(emptyStockForm('out', p(), 'KWD', '2026-12-20').unitCost).toBe('');
  });
  it('builds the record for each kind', () => {
    const today = '2026-12-20';
    expect(validateStock(stockForm('in', { quantity: '5', unitCost: '3.5', supplier: ' Al-Ghanim ' }), { currency: 'KWD', today }).row).toEqual({
      p_kind: 'in', p_quantity: '5', p_unit_cost: '3.500', p_moved_on: today, p_supplier: 'Al-Ghanim', p_note: null, p_set_cost: true,
    });
    expect(validateStock(stockForm('out', { quantity: '2', supplier: 'x' }), { currency: 'KWD', today }).row).toMatchObject({ p_kind: 'out', p_unit_cost: null, p_supplier: null, p_set_cost: false });
    expect(validateStock(stockForm('count', { quantity: '0' }), { currency: 'KWD', today }).row).toMatchObject({ p_kind: 'count', p_quantity: '0' });
  });
  it('refuses zero to add or take out, future days and bad prices', () => {
    const today = '2026-12-20';
    expect(validateStock(stockForm('out', { quantity: '0' }), { currency: 'KWD', today }).errors.quantity).toBe('errors.invalidQuantity');
    expect(validateStock(stockForm('in', { quantity: '' }), { currency: 'KWD', today }).errors.quantity).toBe('errors.required');
    expect(validateStock(stockForm('in', { quantity: '1', unitCost: '' }), { currency: 'KWD', today }).errors.unitCost).toBe('errors.required');
    expect(validateStock(stockForm('in', { quantity: '1', unitCost: '1.2345' }), { currency: 'KWD', today }).errors.unitCost).toBe('errors.invalidAmount');
    expect(validateStock(stockForm('in', { quantity: '1', movedOn: '2026-12-21' }), { currency: 'KWD', today }).errors.movedOn).toBe('parts.stock.futureDay');
    expect(validateStock(stockForm('in', { quantity: '1', movedOn: '20-12-2026' }), { currency: 'KWD', today }).errors.movedOn).toBe('errors.invalidDate');
  });
  it('preview: stock after, cost off profit, count difference', () => {
    const part = p({ in_stock: 10, unit_cost: '4.000' });
    expect(stockPreview(stockForm('in', { quantity: '5', unitCost: '3.5' }), part, 'KWD')).toEqual({ valid: true, after: 1500, diff: 500, money: 17500 });
    expect(stockPreview(stockForm('out', { quantity: '2.5' }), part, 'KWD')).toEqual({ valid: true, after: 750, diff: -250, money: 10000 });
    expect(stockPreview(stockForm('count', { quantity: '8' }), part, 'KWD')).toEqual({ valid: true, after: 800, diff: -200, money: 0 });
    expect(stockPreview(stockForm('count', { quantity: 'x' }), part, 'KWD').valid).toBe(false);
    expect(stockPreview(stockForm('in', { quantity: '1', unitCost: '1.2345' }), part, 'KWD').valid).toBe(false);
  });
});

describe('money from parts (no double counting)', () => {
  const range = { currency: 'KWD', first: '2026-12-01', last: '2026-12-31' };
  const job = (over) => ({ status: 'completed', done_on: '2026-12-10', charge: '0', parts_cost: '0', parts_price: '0', parts_sold_cost: '0', ...over });
  it("Bilal's example: cost 50, sold for 100 -> 50 profit from parts", () => {
    const m = partsMoney({ jobs: [job({ charge: '120', parts_cost: '50', parts_price: '100', parts_sold_cost: '50' })] }, range);
    expect(m).toEqual({ sold: 100000, soldCost: 50000, outCost: 0, profit: 50000, inService: 0, cost: 50000 });
  });
  it('parts with no price are in the service charge: in the month cost, not in parts profit', () => {
    const m = partsMoney({ jobs: [job({ charge: '30', parts_cost: '1.5', parts_price: '0', parts_sold_cost: '0' })] }, range);
    expect(m).toMatchObject({ sold: 0, soldCost: 0, profit: 0, inService: 1500, cost: 1500 });
  });
  it('adds invoices without a job and stock taken out; skips other months, open jobs, void and not-counted invoices', () => {
    const jobs = [
      job({ parts_cost: '100.750', parts_price: '180', parts_sold_cost: '100' }),
      job({ done_on: '2026-11-30', parts_cost: '9', parts_price: '9', parts_sold_cost: '9' }),
      job({ status: 'scheduled', done_on: null, parts_cost: '9', parts_price: '9', parts_sold_cost: '9' }),
    ];
    const inv = (over) => ({ job_id: null, status: 'issued', counts_in_profit: true, issued_on: '2026-12-05', subtotal: '0', parts_sales: '0', parts_cost: '0', ...over });
    const invoices = [
      inv({ parts_sales: '200', parts_cost: '100' }),
      inv({ status: 'void', parts_sales: '50', parts_cost: '10' }),
      inv({ counts_in_profit: false, parts_sales: '50', parts_cost: '10' }),
      inv({ job_id: 'j', parts_sales: '50', parts_cost: '10' }),
      inv({ issued_on: '2027-01-01', parts_sales: '50', parts_cost: '10' }),
    ];
    const outs = [
      { kind: 'out', moved_on: '2026-12-31', cost: '8' },
      { kind: 'out', moved_on: '2027-01-01', cost: '99' },
      { kind: 'in', moved_on: '2026-12-02', cost: '500' }, // buying is not an expense
    ];
    const m = partsMoney({ jobs, invoices, outs }, range);
    expect(m.sold).toBe(380000);
    expect(m.soldCost).toBe(200000);
    expect(m.outCost).toBe(8000);
    expect(m.profit).toBe(172000);
    expect(m.inService).toBe(750);
    // The month's "Parts" line: every cost once (job parts + invoice parts + taken out).
    expect(m.cost).toBe(100750 + 100000 + 8000);
  });
  it('stock taken out counts on its day only', () => {
    expect(stockOutCost([{ kind: 'out', moved_on: '2026-12-01', cost: '1.5' }, { kind: 'adjust', moved_on: '2026-12-02', cost: null }], range)).toBe(1500);
  });
});

describe('history of a part', () => {
  it('Done jobs take stock, open jobs reserve it, cancelled jobs and void invoices use nothing', () => {
    const moves = [{ id: 1, kind: 'in', quantity: '10', moved_on: '2026-12-01', created_at: '2026-12-01T08:00:00Z' }];
    const uses = [
      { id: 2, quantity: '1', job: { status: 'completed', done_on: '2026-12-05' } },
      { id: 3, quantity: '2', job: { status: 'scheduled', scheduled_on: '2026-12-25' } },
      { id: 4, quantity: '3', job: { status: 'cancelled', scheduled_on: '2026-12-03' } },
    ];
    const sales = [
      { id: 5, quantity: '2', invoice: { status: 'issued', issued_on: '2026-12-06', job_id: null } },
      { id: 6, quantity: '1', invoice: { status: 'void', issued_on: '2026-12-07', job_id: null } },
      { id: 7, quantity: '1', invoice: { status: 'issued', issued_on: '2026-12-08', job_id: 'j' } },
    ];
    const h = partHistory(moves, uses, sales);
    expect(h.map((e) => [e.key, e.qty, e.effect])).toEqual([
      ['j-3', 200, 'reserved'],
      ['s-6', 0, 'none'],
      ['s-5', -200, 'stock'],
      ['j-2', -100, 'stock'],
      ['j-4', 300, 'none'],
      ['m-1', 1000, 'stock'],
    ]);
  });
});

describe('parts words', () => {
  it('every unit and stock state has a name in both languages', () => {
    for (const dict of [en, ar]) {
      for (const u of UNITS) {
        expect(dict.parts.units[u], u).toBeTruthy();
        expect(dict.parts.unitShort[u], u).toBeTruthy();
      }
      for (const s of ['ok', 'low', 'out', 'untracked']) expect(dict.parts.states[s], s).toBeTruthy();
      for (const k of ['opening', 'in', 'out', 'adjust']) expect(dict.parts.history[k], k).toBeTruthy();
    }
  });
});
