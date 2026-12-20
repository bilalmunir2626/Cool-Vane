import { describe, it, expect } from 'vitest';
import { ALL_COUNTRIES, GULF, countryGroups, countryName, checkPhone, callingCode, currencyOfCountry, examplePhone, formatPhone } from './countries.js';

describe('countries', () => {
  it('lists every country with a phone code', () => {
    expect(ALL_COUNTRIES.length).toBeGreaterThan(240);
    for (const c of ALL_COUNTRIES) expect(Number(callingCode(c)), c).toBeGreaterThan(0);
  });
  it('puts the Gulf first and keeps every country exactly once', () => {
    const { gulf, rest } = countryGroups('ar');
    expect(gulf).toEqual(GULF);
    const all = [...gulf, ...rest];
    expect(new Set(all).size).toBe(ALL_COUNTRIES.length);
  });
  it('names countries in both languages', () => {
    expect(countryName('KW', 'en')).toBe('Kuwait');
    expect(countryName('KW', 'ar')).toBe('الكويت');
    expect(countryName('PS', 'en')).toBe('Palestine');
    expect(countryName('PS', 'ar')).toBe('فلسطين');
    for (const c of ALL_COUNTRIES) {
      expect(/[؀-ۿ]/.test(countryName(c, 'ar')), c).toBe(true);
    }
  });
  it('knows Gulf phone codes and currencies', () => {
    expect(callingCode('KW')).toBe('965');
    expect(callingCode('SA')).toBe('966');
    expect(currencyOfCountry('KW')).toBe('KWD');
    expect(currencyOfCountry('OM')).toBe('OMR');
    for (const c of ALL_COUNTRIES) expect(currencyOfCountry(c), c).toMatch(/^[A-Z]{3}$/);
  });
});

describe('checkPhone', () => {
  it('accepts real numbers and stores them in international format', () => {
    expect(checkPhone('KW', '500 12345')).toEqual({ ok: true, e164: '+96550012345', country: 'KW' });
    expect(checkPhone('SA', '059 808 3712')).toEqual({ ok: true, e164: '+966598083712', country: 'SA' });
    expect(checkPhone('AE', '٠٥٠١٢٣٤٥٦٧').e164).toBe('+971501234567');
  });
  it('follows the number when a full +code number is pasted', () => {
    expect(checkPhone('KW', '+966 59 808 3712')).toEqual({ ok: true, e164: '+966598083712', country: 'SA' });
  });
  it('rejects wrong or fake numbers', () => {
    expect(checkPhone('KW', '12345678').ok).toBe(false);
    expect(checkPhone('KW', '500').ok).toBe(false);
    expect(checkPhone('KW', 'abc').ok).toBe(false);
    expect(checkPhone('KW', '').ok).toBe(false);
  });
  it('gives an example number for the placeholder', () => {
    expect(examplePhone('KW')).toMatch(/\d/);
  });
  it('shows saved numbers in a readable international format', () => {
    expect(formatPhone('+96550012345')).toBe('+965 500 12345');
    expect(formatPhone('+966598083712')).toBe('+966 59 808 3712');
    expect(formatPhone(null)).toBe('');
  });
});
