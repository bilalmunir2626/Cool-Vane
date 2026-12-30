import { describe, it, expect } from 'vitest';
import { SECTION_KEYS, STANDARD_SECTIONS, accessOf, sectionsToSave, toggleSection, withNeeded } from './access.js';

describe('who may open what', () => {
  it('the owner and admins open everything', () => {
    for (const role of ['owner', 'admin']) {
      const a = accessOf({ role, sections: null });
      expect(a.isAdmin).toBe(true);
      for (const s of SECTION_KEYS) expect(a.can(s), `${role} ${s}`).toBe(true);
    }
    expect(accessOf({ role: 'owner' }).isOwner).toBe(true);
    expect(accessOf({ role: 'admin' }).isOwner).toBe(false);
  });
  it('office staff open the normal sections, without salaries and reports', () => {
    const a = accessOf({ role: 'office', sections: null });
    expect(a.isAdmin).toBe(false);
    expect(a.sections).toEqual(STANDARD_SECTIONS);
    expect(a.can('payroll')).toBe(false);
    expect(a.can('reports')).toBe(false);
  });
  it('or exactly what was switched on for them', () => {
    const accountant = accessOf({ role: 'office', sections: ['reports', 'invoices', 'customers', 'expenses', 'payroll'] });
    expect(accountant.sections).toEqual(['customers', 'invoices', 'expenses', 'payroll', 'reports']);
    expect(accountant.can('leads')).toBe(false);
    expect(accountant.can('leads', 'invoices')).toBe(true);
    expect(accountant.can('leads', 'jobs')).toBe(false);
    expect(accessOf({ role: 'office', sections: [] }).sections).toEqual([]);
  });
  it('technicians open no section, whatever is stored', () => {
    const a = accessOf({ role: 'technician', sections: ['reports'], hide_phones: true });
    expect(a.isTechnician).toBe(true);
    expect(a.hidePhones).toBe(true);
    for (const s of SECTION_KEYS) expect(a.can(s), s).toBe(false);
  });
  it('nothing for someone who was turned off, or is not in a team', () => {
    for (const member of [null, undefined, { role: 'owner', turned_off_at: '2026-12-25T10:00:00Z' }, { role: 'office', sections: ['jobs'], turned_off_at: '2026-12-25T10:00:00Z' }]) {
      const a = accessOf(member);
      expect(a.role).toBeNull();
      expect(a.isAdmin).toBe(false);
      expect(a.sections).toEqual([]);
      expect(a.can(...SECTION_KEYS)).toBe(false);
    }
  });
});

describe('the switches', () => {
  it('jobs and invoices bring customers with them', () => {
    expect(withNeeded(['jobs'])).toEqual(['customers', 'jobs']);
    expect(withNeeded(['invoices', 'leads'])).toEqual(['leads', 'customers', 'invoices']);
    expect(withNeeded(['parts'])).toEqual(['parts']);
    expect(toggleSection([], 'jobs')).toEqual(['customers', 'jobs']);
  });
  it('switching customers off switches jobs and invoices off too', () => {
    expect(toggleSection(STANDARD_SECTIONS, 'customers')).toEqual(['leads', 'parts', 'expenses']);
    expect(toggleSection(['customers', 'jobs'], 'jobs')).toEqual(['customers']);
  });
  it('the normal set is saved as "normal"', () => {
    expect(sectionsToSave(STANDARD_SECTIONS)).toBeNull();
    expect(sectionsToSave([...STANDARD_SECTIONS].reverse())).toBeNull();
    expect(sectionsToSave(STANDARD_SECTIONS.filter((s) => s !== 'customers'))).toBeNull(); // jobs bring customers back
    expect(sectionsToSave(['leads', 'customers'])).toEqual(['leads', 'customers']);
    expect(sectionsToSave([])).toEqual([]);
    expect(sectionsToSave(SECTION_KEYS)).toEqual(SECTION_KEYS);
  });
});
