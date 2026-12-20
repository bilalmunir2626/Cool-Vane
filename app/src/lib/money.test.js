import { describe, it, expect } from 'vitest';
import { toMinor, toDecimalString, formatMoney, sumMinor, monthlyProfit, decimalsFor, CURRENCIES } from './money.js';

describe('decimals per Gulf currency', () => {
  it('uses 3 decimals for dinars and the Omani rial, 2 for the rest', () => {
    expect(decimalsFor('KWD')).toBe(3);
    expect(decimalsFor('BHD')).toBe(3);
    expect(decimalsFor('OMR')).toBe(3);
    expect(decimalsFor('AED')).toBe(2);
    expect(decimalsFor('SAR')).toBe(2);
    expect(decimalsFor('QAR')).toBe(2);
  });
  it('knows other currencies too', () => {
    expect(decimalsFor('USD')).toBe(2);
    expect(decimalsFor('JOD')).toBe(3);
    expect(decimalsFor('IQD')).toBe(0);
  });
  it('always shows exactly that many decimals, whatever the browser', () => {
    for (const code of Object.keys(CURRENCIES)) {
      const d = decimalsFor(code);
      const shown = formatMoney(123456, code, 'en').replace(/[^\d.]/g, '');
      const after = shown.includes('.') ? shown.split('.')[1].length : 0;
      expect(after, code).toBe(d);
    }
  });
  it('rejects unknown currencies', () => {
    expect(() => decimalsFor('XYZ')).toThrow();
  });
});

describe('toMinor', () => {
  it('reads typed amounts', () => {
    expect(toMinor('12.5', 'KWD')).toBe(12500);
    expect(toMinor('12.5', 'AED')).toBe(1250);
    expect(toMinor('0.005', 'KWD')).toBe(5);
    expect(toMinor('1,250.750', 'KWD')).toBe(1250750);
    expect(toMinor('  7 ', 'SAR')).toBe(700);
    expect(toMinor('.5', 'KWD')).toBe(500);
  });
  it('reads numbers from the database', () => {
    expect(toMinor(12.345, 'KWD')).toBe(12345);
    expect(toMinor(0.1, 'AED')).toBe(10);
    expect(toMinor(0, 'KWD')).toBe(0);
  });
  it('rounds extra decimals half away from zero', () => {
    expect(toMinor('1.2345', 'KWD')).toBe(1235);
    expect(toMinor('1.2344', 'KWD')).toBe(1234);
    expect(toMinor('-1.2345', 'KWD')).toBe(-1235);
    expect(toMinor('2.675', 'AED')).toBe(268);
  });
  it('reads Arabic digits', () => {
    expect(toMinor('١٢٫٥', 'KWD')).toBe(12500);
    expect(toMinor('۳۵', 'SAR')).toBe(3500);
  });
  it('returns null for empty or invalid input', () => {
    expect(toMinor('', 'KWD')).toBeNull();
    expect(toMinor('abc', 'KWD')).toBeNull();
    expect(toMinor('1.2.3', 'KWD')).toBeNull();
    expect(toMinor('.', 'KWD')).toBeNull();
    expect(toMinor(null, 'KWD')).toBeNull();
  });
});

describe('toDecimalString', () => {
  it('writes amounts for saving', () => {
    expect(toDecimalString(12500, 'KWD')).toBe('12.500');
    expect(toDecimalString(5, 'KWD')).toBe('0.005');
    expect(toDecimalString(-1250, 'AED')).toBe('-12.50');
    expect(toDecimalString(0, 'SAR')).toBe('0.00');
    expect(toDecimalString(25000, 'IQD')).toBe('25000');
    expect(toDecimalString(-7, 'IQD')).toBe('-7');
  });
  it('handles currencies without decimals', () => {
    expect(toMinor('25000', 'IQD')).toBe(25000);
    expect(toMinor('24999.5', 'IQD')).toBe(25000);
    expect(formatMoney(25000, 'IQD', 'en')).toContain('25,000');
  });
  it('round-trips with toMinor', () => {
    for (const v of [0, 1, 999, 1000, 123456789]) {
      expect(toMinor(toDecimalString(v, 'KWD'), 'KWD')).toBe(v);
    }
  });
});

describe('formatMoney', () => {
  it('shows all decimals with Latin digits', () => {
    const en = formatMoney(1250500, 'KWD', 'en');
    expect(en).toContain('1,250.500');
    expect(en).toContain('KWD');
    const ar = formatMoney(1250500, 'KWD', 'ar');
    expect(ar).toMatch(/1[,٬]250[.٫]500/);
    expect(ar).not.toMatch(/[٠-٩]/);
    expect(formatMoney(1250, 'AED', 'en')).toContain('12.50');
  });
});

describe('profit math', () => {
  it('avoids decimal drift: 0.1 + 0.2 is exactly 0.3', () => {
    const total = sumMinor([toMinor('0.1', 'KWD'), toMinor('0.2', 'KWD')]);
    expect(total).toBe(toMinor('0.3', 'KWD'));
  });
  it('profit = revenue - parts - payroll - marketing - other expenses', () => {
    const p = monthlyProfit({
      revenue: toMinor('5000', 'KWD'),
      parts: toMinor('1200.250', 'KWD'),
      payroll: toMinor('1800', 'KWD'),
      marketing: toMinor('300.5', 'KWD'),
      otherExpenses: toMinor('450.125', 'KWD'),
    });
    expect(toDecimalString(p, 'KWD')).toBe('1249.125');
  });
  it('shows a loss as a negative number', () => {
    const p = monthlyProfit({ revenue: 100000, payroll: 150000 });
    expect(p).toBe(-50000);
  });
  it('treats missing parts as zero', () => {
    expect(monthlyProfit({})).toBe(0);
  });
  it('refuses non whole numbers so bad data is caught early', () => {
    expect(() => monthlyProfit({ revenue: 10.5 })).toThrow();
  });
});
