import { describe, it, expect } from 'vitest';
import { accessOf } from '../lib/access.js';
import { DASHBOARD, MY_JOBS, PLACEHOLDER_PAGES, SECTIONS, SETTINGS, canOpen, findNavItem, firstPath, homeItem, navFor, tabBarFor } from './nav.js';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';

const person = (role, sections = null) => accessOf({ role, sections });
const keys = (access) => navFor(access).flatMap((g) => g.items.map((i) => i.key));
const tabs = (access) => tabBarFor(access).map((i) => i.key);

describe('navigation', () => {
  it('finds the section for a page address', () => {
    expect(findNavItem('/').key).toBe('dashboard');
    expect(findNavItem('/jobs').key).toBe('jobs');
    expect(findNavItem('/jobs/42').key).toBe('jobs');
    expect(findNavItem('/settings').key).toBe('settings');
    expect(findNavItem('/nope')).toBeNull();
  });
  it('every page has a short name for the phone tab bar in both languages', () => {
    for (const item of [DASHBOARD, MY_JOBS, SETTINGS, ...SECTIONS]) {
      expect(en.nav.short[item.key], item.key).toBeTruthy();
      expect(ar.nav.short[item.key], item.key).toBeTruthy();
      expect(en.nav[item.key], item.key).toBeTruthy();
      expect(ar.nav[item.key], item.key).toBeTruthy();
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
    expect(SECTIONS.map((i) => i.key).sort()).toEqual(['customers', 'dispatch', 'expenses', 'invoices', 'jobs', 'leads', 'parts', 'payroll', 'reports']);
    expect(PLACEHOLDER_PAGES).toEqual([]);
    expect(findNavItem('/parts').key).toBe('parts');
    expect(findNavItem('/dispatch').key).toBe('dispatch');
    expect(findNavItem('/leads').key).toBe('leads');
    expect(findNavItem('/invoices').key).toBe('invoices');
    expect(findNavItem('/payroll').key).toBe('payroll');
    expect(findNavItem('/expenses').key).toBe('expenses');
    expect(findNavItem('/reports').key).toBe('reports');
  });
  it('the owner and admins see every section', () => {
    for (const role of ['owner', 'admin']) expect(keys(person(role)), role).toHaveLength(SECTIONS.length);
    expect(tabs(person('owner'))).toEqual(['dashboard', 'leads', 'jobs', 'dispatch']);
  });
  it('office staff do not see salaries and reports, unless they were switched on', () => {
    expect(keys(person('office'))).toEqual(['leads', 'customers', 'jobs', 'dispatch', 'parts', 'invoices', 'expenses']);
    const accountant = person('office', ['customers', 'invoices', 'expenses', 'payroll', 'reports']);
    expect(keys(accountant)).toEqual(['customers', 'invoices', 'expenses', 'payroll', 'reports']);
    expect(tabs(accountant)).toEqual(['dashboard', 'invoices', 'expenses', 'reports']);
  });
  it('the calendar comes with Jobs', () => {
    expect(keys(person('office', ['customers', 'jobs']))).toEqual(['customers', 'jobs', 'dispatch']);
  });
  it('technicians see no section, only their own jobs', () => {
    expect(keys(person('technician'))).toEqual([]);
    expect(homeItem(person('technician'))).toBe(MY_JOBS);
    expect(tabs(person('technician'))).toEqual(['myJobs']);
    expect(firstPath(person('technician'))).toBe('/');
    expect(findNavItem('/', MY_JOBS)).toBe(MY_JOBS);
  });
  it('someone without anything for the dashboard starts on their first section', () => {
    const sales = person('office', ['leads', 'customers']);
    expect(homeItem(sales)).toBeNull();
    expect(firstPath(sales)).toBe('/leads');
    expect(tabs(sales)).toEqual(['leads', 'customers']);
    expect(firstPath(person('office', ['parts']))).toBe('/parts');
    expect(firstPath(person('office', ['jobs', 'customers']))).toBe('/');
    expect(firstPath(person('office', []))).toBeNull();
  });
  it('knows which links a person can open', () => {
    const reports = person('office', ['reports', 'customers', 'parts']);
    expect(['/reports', '/customers?customer=1', '/parts?part=2', '/', '/settings'].filter((to) => !canOpen(reports, to))).toEqual([]);
    expect(['/jobs?job=1', '/invoices?invoice=2', '/payroll?person=3', '/expenses?month=2026-12', '/leads', '/dispatch'].filter((to) => canOpen(reports, to))).toEqual([]);
    expect(canOpen(person('admin'), '/payroll?person=3')).toBe(true);
    expect(canOpen(person('technician'), '/jobs?job=1')).toBe(false);
  });
  it('nobody without a role sees anything', () => {
    for (const nobody of [accessOf(null), accessOf({ role: 'owner', turned_off_at: '2026-01-01' })]) {
      expect(keys(nobody)).toEqual([]);
      expect(tabs(nobody)).toEqual([]);
    }
  });
});
