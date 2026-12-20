import { describe, it, expect } from 'vitest';
import { STAFF_COLORS, emptyStaffForm, findSameName, initials, nextColor, sortStaff, staffToForm, validateStaff } from './staff.js';

const staff = [
  { id: 's1', name: 'Ahmed Ali', color: 'blue', active: true, position: 2 },
  { id: 's2', name: 'أحمد', color: 'teal', active: true, position: 1 },
  { id: 's3', name: 'Old Tech', color: 'violet', active: false, position: 3 },
];

describe('technicians', () => {
  it('gives each new technician the least used colour', () => {
    expect(nextColor([])).toBe('blue');
    expect(nextColor(staff)).toBe('amber'); // skips colours in use, and the one kept by someone off the calendar
    expect(nextColor(STAFF_COLORS.slice(0, 9).map((color, i) => ({ id: `a${i}`, color, active: true })).concat({ id: 'z', color: 'slate', active: false }))).toBe('slate'); // off-calendar colour is reused before doubling up
    const all = STAFF_COLORS.map((color, i) => ({ id: `x${i}`, color, active: true }));
    expect(nextColor(all)).toBe('blue');
    expect(nextColor([...all, { id: 'y', color: 'blue', active: true }])).toBe('teal');
    expect(emptyStaffForm(staff).color).toBe('amber');
  });

  it('makes initials in both languages', () => {
    expect(initials('Ahmed Ali')).toBe('AA');
    expect(initials('ravi')).toBe('RA');
    expect(initials('  محمد  العنزي ')).toBe('ما');
    expect(initials('')).toBe('?');
  });

  it('spots the same name in any capitals or Arabic letter form', () => {
    expect(findSameName(staff, '  ahmed ali ')?.id).toBe('s1');
    expect(findSameName(staff, 'احمد')?.id).toBe('s2');
    expect(findSameName(staff, 'Ahmed Ali', 's1')).toBeNull();
    expect(findSameName(staff, 'Ravi')).toBeNull();
  });

  it('checks the form', () => {
    expect(validateStaff({ name: '', phone: '', phoneCountry: 'KW', color: 'blue' }, staff).errors.name).toBe('errors.required');
    expect(validateStaff({ name: 'x'.repeat(81), phone: '', phoneCountry: 'KW', color: 'blue' }, staff).errors.name).toBe('errors.tooLong');
    expect(validateStaff({ name: 'AHMED ALI', phone: '', phoneCountry: 'KW', color: 'blue' }, staff).errors.name).toBe('errors.duplicateName');
    expect(validateStaff({ name: 'Ravi', phone: '123', phoneCountry: 'KW', color: 'blue' }, staff).errors.phone).toBe('errors.invalidPhone');
    expect(validateStaff({ name: '  Ravi   Kumar ', phone: '5000 1234', phoneCountry: 'KW', color: 'pink' }, staff)).toEqual({
      row: { name: 'Ravi Kumar', phone: '+96550001234', phone_country: 'KW', color: 'blue' },
    });
    // Editing keeps its own name.
    expect(validateStaff(staffToForm(staff[0]), staff, 's1').row.name).toBe('Ahmed Ali');
  });

  it('lists active technicians first, in calendar order', () => {
    expect(sortStaff(staff).map((s) => s.id)).toEqual(['s2', 's1', 's3']);
  });
});
