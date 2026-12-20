import { describe, it, expect } from 'vitest';
import { findNavItem, navFor, TAB_BAR, SECTIONS, PLACEHOLDER_PAGES } from './nav.js';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';

describe('navigation', () => {
  it('finds the section for a page address', () => {
    expect(findNavItem('/').key).toBe('dashboard');
    expect(findNavItem('/jobs').key).toBe('jobs');
    expect(findNavItem('/jobs/42').key).toBe('jobs');
    expect(findNavItem('/settings').key).toBe('settings');
    expect(findNavItem('/nope')).toBeNull();
  });
  it('has 4 tab bar items, each with a short name in both languages', () => {
    expect(TAB_BAR).toHaveLength(4);
    for (const item of TAB_BAR) {
      expect(en.nav.short[item.key], item.key).toBeTruthy();
      expect(ar.nav.short[item.key], item.key).toBeTruthy();
    }
  });
  it('every section has a name and description in both languages', () => {
    for (const item of SECTIONS) {
      for (const dict of [en, ar]) {
        expect(dict.nav[item.key], item.key).toBeTruthy();
        expect(dict.pages[item.key], item.key).toBeTruthy();
      }
    }
  });
  it('built sections are not shown as "Coming soon"', () => {
    for (const key of ['leads', 'customers', 'jobs', 'dispatch', 'invoices']) expect(PLACEHOLDER_PAGES.some((i) => i.key === key), key).toBe(false);
    expect(PLACEHOLDER_PAGES.some((i) => i.key === 'parts')).toBe(true);
    expect(findNavItem('/dispatch').key).toBe('dispatch');
    expect(findNavItem('/leads').key).toBe('leads');
    expect(findNavItem('/invoices').key).toBe('invoices');
  });
  it('technicians do not see Invoices; the office does', () => {
    const keys = (role) => navFor(role).flatMap((g) => g.items.map((i) => i.key));
    expect(keys('technician')).not.toContain('invoices');
    expect(keys('technician')).toContain('jobs');
    for (const role of ['owner', 'admin', 'office']) expect(keys(role), role).toContain('invoices');
    expect(keys('owner')).toHaveLength(SECTIONS.length);
  });
});
