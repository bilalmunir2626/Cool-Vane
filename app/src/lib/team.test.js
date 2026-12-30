import { describe, expect, it } from 'vitest';
import { STANDARD_SECTIONS, sameSections, withNeeded } from './access.js';
import {
  PRESETS,
  canManage,
  changedAccess,
  emptyTeamForm,
  freeStaff,
  inviteLink,
  isEmail,
  matchesMember,
  pickStaff,
  presetOf,
  sameStaff,
  sortMembers,
  tidyEmail,
  toTeamForm,
  validateTeamForm,
} from './team.js';
import { formatMoment } from './time.js';

const form = (changes) => ({ ...emptyTeamForm(), name: 'Sara Ahmed', isNew: true, ...changes });
const member = (changes) => ({ user_id: 'u1', role: 'office', name: 'Sara Ahmed', email: 'sara@alnoor.com', phone: null, staff_id: null, sections: null, hide_phones: false, ...changes });

describe('who may change whom', () => {
  it('nobody changes the owner, and only the owner changes admins', () => {
    const may = (me) => ['owner', 'admin', 'office', 'technician'].filter((role) => canManage(me, role));
    expect(may('owner')).toEqual(['admin', 'office', 'technician']);
    expect(may('admin')).toEqual(['office', 'technician']);
    expect(may('office')).toEqual([]);
    expect(may('technician')).toEqual([]);
  });
});

describe('email addresses', () => {
  it('cleans what phones and copied text bring along', () => {
    expect(tidyEmail('  Sara@AlNoor.com ')).toBe('sara@alnoor.com');
    expect(tidyEmail('\u202asara@alnoor.com\u202c')).toBe('sara@alnoor.com');
    expect(tidyEmail(null)).toBe('');
  });
  it('knows a good address from a typing mistake', () => {
    for (const good of ['a@b.co', 'sara.ahmed+work@al-noor.com.kw', "o'neil@x.io"]) expect(isEmail(good), good).toBe(true);
    for (const bad of ['', 'sara', 'sara@', '@alnoor.com', 'sara@alnoor', 'sara@alnoor.', 'sara@-alnoor.com', 'sara ahmed@alnoor.com', 'sara@al noor.com', 'sara@@alnoor.com', 'سارة@alnoor.com', `${'a'.repeat(250)}@b.co`]) {
      expect(isEmail(bad), bad).toBe(false);
    }
  });
});

describe('the form', () => {
  it('gives the database what it needs', () => {
    expect(validateTeamForm(form({ name: '  Sara   Ahmed ', email: ' Sara@AlNoor.com', phone: '5000 1234' }))).toEqual({
      person: { name: 'Sara Ahmed', email: 'sara@alnoor.com', phone: '+96550001234', phone_country: 'KW', role: 'office', sections: null, hide_phones: false, staff_id: null, lang: 'en' },
    });
  });
  it('asks for a person, and for an email only when it is sent by email', () => {
    expect(validateTeamForm(emptyTeamForm()).errors).toEqual({ name: 'team.errors.who' });
    expect(validateTeamForm(form({ name: '' })).errors).toEqual({ name: 'errors.required' });
    expect(validateTeamForm(form({ name: 'x'.repeat(81) })).errors).toEqual({ name: 'errors.tooLong' });
    expect(validateTeamForm(form()).errors).toBeUndefined();
    expect(validateTeamForm(form(), { needs: 'email' }).errors).toEqual({ email: 'team.errors.emailNeeded' });
    expect(validateTeamForm(form({ email: 'sara@', phone: '12' })).errors).toEqual({ email: 'errors.invalidEmail', phone: 'errors.invalidPhone' });
  });
  it('an office person needs at least one section', () => {
    expect(validateTeamForm(form({ sections: [] })).errors).toEqual({ sections: 'team.errors.sections' });
    expect(validateTeamForm(form({ sections: [], role: 'technician' })).errors).toBeUndefined();
  });
  it('switches belong to their own role only', () => {
    const { person: technician } = validateTeamForm(form({ role: 'technician', sections: ['leads'], hidePhones: true }));
    expect(technician).toMatchObject({ sections: null, hide_phones: true });
    const { person: office } = validateTeamForm(form({ role: 'office', sections: ['leads', 'customers'], hidePhones: true }));
    expect(office).toMatchObject({ sections: ['leads', 'customers'], hide_phones: false });
    const { person: admin } = validateTeamForm(form({ role: 'admin', sections: ['leads'], hidePhones: true }));
    expect(admin).toMatchObject({ sections: null, hide_phones: false });
  });
  it('fills in what the staff list knows', () => {
    const ali = { id: 's1', name: 'Ali', is_technician: true, phone: '+971501234567', phone_country: 'AE' };
    expect(pickStaff(emptyTeamForm(), ali)).toMatchObject({ staffId: 's1', isNew: false, name: 'Ali', phone: '+971501234567', phoneCountry: 'AE', role: 'technician' });
    expect(pickStaff(emptyTeamForm(), { id: 's2', name: 'Huda', is_technician: false, phone: null })).toMatchObject({ role: 'office', phone: '', phoneCountry: 'KW' });
  });
});

describe('ready-made sets', () => {
  it('are made of sections that exist, and nothing is missing that belongs with them', () => {
    for (const [name, sections] of Object.entries(PRESETS)) expect(sameSections(sections, withNeeded(sections)), name).toBe(true);
  });
  it('are recognised whatever the order', () => {
    expect(presetOf(STANDARD_SECTIONS)).toBe('normal');
    expect(presetOf(['customers', 'leads'])).toBe('sales');
    expect(presetOf(['leads'])).toBeNull();
  });
});

describe('changing someone', () => {
  const change = (before, changes) => changedAccess(before, validateTeamForm({ ...toTeamForm(before), ...changes }).person);
  it('saves only what is different', () => {
    expect(change(member(), {})).toEqual({});
    expect(change(member(), { name: 'Sara Ali' })).toEqual({ name: 'Sara Ali' });
    expect(change(member(), { sections: ['leads', 'customers'] })).toEqual({ sections: ['leads', 'customers'] });
    expect(change(member({ sections: ['leads', 'customers'] }), { sections: STANDARD_SECTIONS })).toEqual({ sections: null });
    expect(change(member({ phone: '+96550001234' }), {})).toEqual({});
    expect(change(member({ phone: '+96550001234' }), { phone: '' })).toEqual({ phone: null });
  });
  it('a new role takes the switches of the old one away', () => {
    expect(change(member({ sections: ['leads', 'customers'] }), { role: 'admin' })).toEqual({ role: 'admin', sections: null });
    expect(change(member({ role: 'technician', staff_id: 's1', hide_phones: true }), { role: 'office' })).toEqual({ role: 'office', hide_phones: false });
  });
  it('a technician without a name on the calendar gets one', () => {
    expect(change(member({ role: 'technician' }), {})).toEqual({ staff_id: null });
    expect(change(member({ role: 'technician', staff_id: 's1' }), {})).toEqual({});
  });
});

describe('the staff list', () => {
  const staff = [
    { id: 's1', name: 'Ali Hassan' },
    { id: 's2', name: 'Ravi Kumar' },
    { id: 's3', name: 'Huda' },
  ];
  it('offers only people without a login or an invitation', () => {
    const team = { members: [member({ staff_id: 's1' })], invites: [{ kind: 'invite', staff_id: 's2' }] };
    expect(freeStaff(staff, team).map((s) => s.id)).toEqual(['s3']);
    expect(freeStaff(staff, team, 's2').map((s) => s.id)).toEqual(['s2', 's3']);
    // Someone who was turned off can be invited again, and a new-password link is not an invitation.
    expect(freeStaff(staff, { members: [member({ staff_id: 's1', turned_off_at: '2026-01-01' })], invites: [{ kind: 'password', staff_id: 's2' }] })).toHaveLength(3);
  });
  it('notices a typed name that is in the list already', () => {
    expect(sameStaff(form({ name: ' ali  hassan' }), staff)?.id).toBe('s1');
    expect(sameStaff(form({ name: 'Ali' }), staff)).toBeFalsy();
    expect(sameStaff(form({ name: 'Ali Hassan', staffId: 's1' }), staff)).toBeNull();
  });
});

describe('the list on the page', () => {
  it('starts with you, then goes by role and name', () => {
    const people = [
      member({ user_id: 't', role: 'technician', name: 'Ali' }),
      member({ user_id: 'o2', name: 'Zain' }),
      member({ user_id: 'o1', name: 'Huda' }),
      member({ user_id: 'boss', role: 'owner', name: 'Yousef' }),
      member({ user_id: 'me', role: 'admin', name: 'Sara' }),
      member({ user_id: 'x', role: 'admin', name: null, email: 'a@b.co' }),
    ];
    expect(sortMembers(people, 'me').map((p) => p.user_id)).toEqual(['me', 'boss', 'x', 'o1', 'o2', 't']);
  });
  it('is searched by name, email or phone', () => {
    const person = member({ name: 'أحمد علي', phone: '+96550001234' });
    for (const q of ['', 'احمد', 'SARA@', '5000 1234']) expect(matchesMember(person, q), q).toBe(true);
    for (const q of ['ravi', '12']) expect(matchesMember(person, q), q).toBe(false);
  });
});

it('the link is an address of the app', () => {
  expect(inviteLink('https://app.coolvane.com', 'Ab12')).toBe('https://app.coolvane.com/join/Ab12');
});

it('says until when it works with the 12-hour clock', () => {
  const day = { weekday: 'short', day: 'numeric', month: 'short' };
  expect(formatMoment('2027-01-01T20:38:00Z', 'Asia/Kuwait', 'en', day)).toBe('Fri 1 Jan, 11:38\u00a0PM');
  expect(formatMoment('2027-01-01T21:05:00Z', 'Asia/Kuwait', 'en', day)).toBe('Sat 2 Jan, 12:05\u00a0AM');
  expect(formatMoment('2027-01-01T09:00:00Z', 'Asia/Kuwait', 'en')).toBe('12:00\u00a0PM');
  expect(formatMoment('2027-01-01T20:38:00Z', 'Asia/Kuwait', 'ar', day)).toMatch(/1 يناير.*11:38\u00a0م$/);
});
