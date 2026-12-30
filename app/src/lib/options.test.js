import { describe, it, expect } from 'vitest';
import { checkOptionLabel, findSameLabel, isKnownOption, optionChoices, tidyLabel } from './options.js';
import { validateLead, emptyLeadForm } from './leads.js';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';

const custom = [
  { id: 'b', kind: 'lead_source', label: 'TV advert', hidden: false, created_at: '2026-12-15T10:00:00Z' },
  { id: 'a', kind: 'lead_source', label: 'Facebook', hidden: false, created_at: '2026-12-14T10:00:00Z' },
  { id: 'h', kind: 'lead_source', label: 'Old flyer', hidden: true, created_at: '2026-12-01T10:00:00Z' },
  { id: 's', kind: 'service', label: 'Duct cleaning', hidden: false, created_at: '2026-12-14T10:00:00Z' },
  { id: 'e', kind: 'expense_category', label: 'Staff housing', hidden: false, created_at: '2026-12-14T10:00:00Z' },
];
const namesOf = (group) => Object.fromEntries(Object.keys(en[group]).map((k) => [k, [en[group][k], ar[group][k]]]));

describe('your own sources, services and expense categories', () => {
  it('tidies and checks a new name', () => {
    expect(tidyLabel('  Facebook   Ads ')).toBe('Facebook Ads');
    expect(checkOptionLabel('   ')).toBe('errors.required');
    expect(checkOptionLabel('a'.repeat(41))).toBe('errors.tooLong');
    expect(checkOptionLabel('Facebook')).toBeNull();
  });

  it('lists built-in ones, then your own (oldest first), with Other last; hidden ones left out', () => {
    const values = optionChoices('lead_source', custom).map((o) => o.value);
    expect(values.slice(-3)).toEqual(['a', 'b', 'other']);
    expect(values).not.toContain('h');
    expect(values).not.toContain('s');
    expect(values[0]).toBe('whatsapp');
  });

  it('keeps a hidden one when a record already uses it', () => {
    expect(optionChoices('lead_source', custom, { keep: 'h' }).map((o) => o.value)).toContain('h');
  });

  it('finds the same name in either language, any capitals, hidden ones too', () => {
    const names = namesOf('sources');
    expect(findSameLabel('lead_source', ' whatsapp ', custom, names)).toEqual({ value: 'whatsapp', hidden: false });
    expect(findSameLabel('lead_source', 'واتساب', custom, names)).toEqual({ value: 'whatsapp', hidden: false });
    expect(findSameLabel('lead_source', 'FACEBOOK', custom, names)).toEqual({ value: 'a', hidden: false });
    expect(findSameLabel('lead_source', 'old flyer', custom, names)).toEqual({ value: 'h', hidden: true });
    expect(findSameLabel('lead_source', 'Duct cleaning', custom, names)).toBeNull(); // that one is a service
    expect(findSameLabel('lead_source', 'Billboard', custom, names)).toBeNull();
  });

  it('knows which values are allowed for each kind', () => {
    expect(isKnownOption('lead_source', 'google', custom)).toBe(true);
    expect(isKnownOption('lead_source', 'a', custom)).toBe(true);
    expect(isKnownOption('service', 'a', custom)).toBe(false);
    expect(isKnownOption('service', 's', custom)).toBe(true);
  });

  it('expense categories work the same way', () => {
    const values = optionChoices('expense_category', custom).map((o) => o.value);
    expect(values[0]).toBe('rent');
    expect(values.slice(-2)).toEqual(['e', 'other']);
    expect(isKnownOption('expense_category', 'fuel', custom)).toBe(true);
    expect(isKnownOption('expense_category', 'e', custom)).toBe(true);
    expect(isKnownOption('expense_category', 's', custom)).toBe(false); // that one is a service
    const names = namesOf('expenseCategories');
    expect(findSameLabel('expense_category', 'الإيجار', custom, names)).toEqual({ value: 'rent', hidden: false });
    expect(findSameLabel('expense_category', 'staff housing', custom, names)).toEqual({ value: 'e', hidden: false });
    expect(findSameLabel('lead_source', 'Rent', custom, namesOf('sources'))).toBeNull(); // each list has its own names
  });

  it('a lead can use your own source and service', () => {
    const form = { ...emptyLeadForm('KW'), name: 'Ali', source: 'a', service: 's' };
    expect(validateLead(form, 'KWD').errors.source).toBe('errors.required');
    const r = validateLead(form, 'KWD', custom);
    expect(r.row).toMatchObject({ source: 'a', service: 's' });
  });
});
