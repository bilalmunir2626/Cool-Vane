import { describe, it, expect } from 'vitest';
import {
  applyStageChange,
  emptyLeadForm,
  filterLeads,
  findDuplicate,
  followUpState,
  leadStats,
  leadToForm,
  leadValue,
  matchesSearch,
  presetDate,
  sortLeads,
  validateLead,
  whatsappLink,
} from './leads.js';

const form = (over = {}) => ({ ...emptyLeadForm('KW'), name: 'Mohammed', ...over });
const lead = (over = {}) => ({
  id: over.id || Math.random().toString(36).slice(2),
  name: 'Lead',
  phone: null,
  area: null,
  source: 'whatsapp',
  stage: 'new',
  estimated_value: null,
  follow_up_on: null,
  created_at: '2026-12-01T08:00:00+00:00',
  closed_at: null,
  ...over,
});

describe('adding and editing a lead', () => {
  it('needs only a name; everything else can stay empty', () => {
    const { row, errors } = validateLead(form(), 'KWD');
    expect(errors).toBeUndefined();
    expect(row).toEqual({
      name: 'Mohammed',
      phone: null,
      phone_country: null,
      source: 'whatsapp',
      service: null,
      area: null,
      follow_up_on: null,
      estimated_value: null,
      notes: null,
    });
  });

  it('refuses an empty name', () => {
    expect(validateLead(form({ name: '   ' }), 'KWD').errors.name).toBe('errors.required');
  });

  it('saves phone numbers in one international format, also when typed in Arabic digits', () => {
    expect(validateLead(form({ phone: '5001 2345' }), 'KWD').row.phone).toBe('+96550012345');
    expect(validateLead(form({ phone: '٥٠٠١٢٣٤٥' }), 'KWD').row.phone).toBe('+96550012345');
    // A pasted Saudi number keeps its own country.
    const pasted = validateLead(form({ phone: '+966 59 808 3712' }), 'KWD').row;
    expect(pasted.phone).toBe('+966598083712');
    expect(pasted.phone_country).toBe('SA');
  });

  it('refuses a phone number that is not valid for the country', () => {
    expect(validateLead(form({ phone: '123' }), 'KWD').errors.phone).toBe('errors.invalidPhone');
  });

  it('keeps the estimated value exact for 3-decimal and 2-decimal currencies', () => {
    expect(validateLead(form({ value: '180.5' }), 'KWD').row.estimated_value).toBe('180.500');
    expect(validateLead(form({ value: '1,250.125' }), 'KWD').row.estimated_value).toBe('1250.125');
    expect(validateLead(form({ value: '١٢٠٫٥' }), 'KWD').row.estimated_value).toBe('120.500');
    expect(validateLead(form({ value: '99.999' }), 'AED').row.estimated_value).toBe('100.00');
    expect(validateLead(form({ value: '0' }), 'KWD').row.estimated_value).toBe('0.000');
  });

  it('refuses a negative or unreadable value', () => {
    expect(validateLead(form({ value: '-5' }), 'KWD').errors.value).toBe('errors.invalidAmount');
    expect(validateLead(form({ value: 'abc' }), 'KWD').errors.value).toBe('errors.invalidAmount');
    expect(validateLead(form({ value: '999999999999' }), 'KWD').errors.value).toBe('errors.invalidAmount');
  });

  it('turns a saved lead back into the same form values', () => {
    const saved = { name: 'Fatima', phone: '+96566127788', phone_country: 'KW', source: 'instagram', service: 'repair', area: 'Hawalli', follow_up_on: '2026-12-20', estimated_value: 75.5, notes: 'Split AC' };
    const f = leadToForm(saved, 'KWD');
    expect(f.value).toBe('75.500');
    expect(validateLead(f, 'KWD').row).toEqual({ ...saved, estimated_value: '75.500' });
  });
});

describe('follow-ups', () => {
  const today = '2026-12-15';
  it('marks late, today and upcoming follow-ups for open leads only', () => {
    expect(followUpState(lead({ follow_up_on: '2026-12-14' }), today)).toBe('overdue');
    expect(followUpState(lead({ follow_up_on: today }), today)).toBe('today');
    expect(followUpState(lead({ follow_up_on: '2026-12-16' }), today)).toBe('upcoming');
    expect(followUpState(lead({ follow_up_on: '2026-12-14', stage: 'won' }), today)).toBeNull();
    expect(followUpState(lead(), today)).toBeNull();
  });

  it('"Tomorrow" means tomorrow in the company time zone, not on the user\'s computer', () => {
    // 22:30 UTC on 15 Dec is already 01:30 on 16 Dec in Kuwait.
    const now = new Date('2026-12-15T22:30:00Z');
    expect(presetDate(0, 'Asia/Kuwait', now)).toBe('2026-12-16');
    expect(presetDate(1, 'Asia/Kuwait', now)).toBe('2026-12-17');
    expect(presetDate(1, 'America/New_York', now)).toBe('2026-12-16');
    expect(presetDate(7, 'Asia/Kuwait', new Date('2026-12-28T10:00:00Z'))).toBe('2027-01-04');
  });
});

describe('search and filters', () => {
  const list = [
    lead({ id: 'a', name: 'أحمد الصباح', phone: '+96550012345', area: 'السالمية', stage: 'new', follow_up_on: '2026-12-15' }),
    lead({ id: 'b', name: 'Fatima Al-Kandari', phone: '+923001234567', area: 'Hawalli', stage: 'contacted', source: 'instagram', follow_up_on: '2026-12-10', created_at: '2026-12-05T08:00:00+00:00' }),
    lead({ id: 'c', name: 'Khalid', stage: 'won', closed_at: '2026-12-12T08:00:00+00:00' }),
    lead({ id: 'd', name: 'Noura', stage: 'lost', closed_at: '2026-12-13T08:00:00+00:00', follow_up_on: '2026-12-01' }),
  ];
  const ids = (rows) => rows.map((r) => r.id);

  it('finds by name in any spelling of alef, by area, and by phone in any format', () => {
    expect(matchesSearch(list[0], 'احمد')).toBe(true);
    expect(matchesSearch(list[0], 'سالمية')).toBe(true);
    expect(matchesSearch(list[0], '5001 2345')).toBe(true);
    expect(matchesSearch(list[0], '+965 5001')).toBe(true);
    expect(matchesSearch(list[1], '0300 1234567')).toBe(true);
    expect(matchesSearch(list[1], 'fatima')).toBe(true);
    expect(matchesSearch(list[1], 'khalid')).toBe(false);
    expect(matchesSearch(list[1], '12')).toBe(false);
  });

  it('filters by tab and source', () => {
    const today = '2026-12-15';
    expect(ids(filterLeads(list, { tab: 'open', today }))).toEqual(['a', 'b']);
    expect(ids(filterLeads(list, { tab: 'all', today }))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(filterLeads(list, { tab: 'due', today }))).toEqual(['a', 'b']);
    expect(ids(filterLeads(list, { tab: 'won', today }))).toEqual(['c']);
    expect(ids(filterLeads(list, { tab: 'open', source: 'instagram', today }))).toEqual(['b']);
  });

  it('shows the latest follow-up first in "Follow up", newest first elsewhere', () => {
    const due = filterLeads(list, { tab: 'due', today: '2026-12-15' });
    expect(ids(sortLeads(due, 'due'))).toEqual(['b', 'a']);
    expect(ids(sortLeads(list, 'all'))).toEqual(['b', 'a', 'c', 'd']);
  });
});

describe('numbers at the top of the page', () => {
  it('counts this month in the company time zone', () => {
    const leads = [
      // Won at 00:30 on 1 Feb in Kuwait (21:30 UTC on 31 Jan): counts in February.
      lead({ stage: 'won', estimated_value: 250.5, closed_at: '2026-01-31T21:30:00Z', created_at: '2026-01-20T08:00:00Z' }),
      // Won at 23:30 on 31 Jan in Kuwait: January, not this month.
      lead({ stage: 'won', estimated_value: 100, closed_at: '2026-01-31T20:30:00Z', created_at: '2026-01-20T08:00:00Z' }),
      lead({ stage: 'lost', closed_at: '2026-02-03T08:00:00Z', created_at: '2026-02-02T08:00:00Z' }),
      lead({ stage: 'new', estimated_value: '80.250', follow_up_on: '2026-02-04', created_at: '2026-02-01T05:00:00Z' }),
      lead({ stage: 'quote_sent', estimated_value: 1000, follow_up_on: '2026-02-05', created_at: '2026-02-01T05:00:00Z' }),
    ];
    const s = leadStats(leads, { currency: 'KWD', timeZone: 'Asia/Kuwait', now: new Date('2026-02-05T09:00:00Z') });
    expect(s.open).toBe(2);
    expect(s.openValue).toBe(1080250);
    expect(s.wonThisMonth).toBe(1);
    expect(s.wonValueThisMonth).toBe(250500);
    expect(s.lostThisMonth).toBe(1);
    expect(s.winRate).toBe(50);
    expect(s.due).toBe(2);
    expect(s.overdue).toBe(1);
    expect(s.newThisMonth).toBe(3);
    expect(s.count).toEqual({ new: 1, contacted: 0, quote_sent: 1, won: 2, lost: 1 });
  });

  it('counts from the day the company month starts', () => {
    const won = (closed_at) => lead({ stage: 'won', estimated_value: 10, closed_at, created_at: '2026-01-02T08:00:00Z' });
    // Start 26: February is 26 January to 25 February. 26 January starts at 21:00 UTC on the 25th in Kuwait.
    const leads = [won('2026-01-25T20:59:00Z'), won('2026-01-25T21:00:00Z'), won('2026-02-20T08:00:00Z')];
    const opts = { currency: 'KWD', timeZone: 'Asia/Kuwait', now: new Date('2026-02-20T09:00:00Z') };
    expect(leadStats(leads, { ...opts, monthStart: 26 })).toMatchObject({ wonThisMonth: 2, wonValueThisMonth: 20000 });
    expect(leadStats(leads, opts)).toMatchObject({ wonThisMonth: 1, wonValueThisMonth: 10000 });
  });

  it('has no win rate until something is won or lost this month', () => {
    expect(leadStats([lead()], { currency: 'KWD', timeZone: 'Asia/Kuwait' }).winRate).toBeNull();
  });

  it('reads values the database sends as numbers or text', () => {
    expect(leadValue(lead({ estimated_value: 12.5 }), 'KWD')).toBe(12500);
    expect(leadValue(lead({ estimated_value: '12.500' }), 'KWD')).toBe(12500);
    expect(leadValue(lead({ estimated_value: null }), 'KWD')).toBe(0);
  });
});

describe('helpers', () => {
  it('finds the same phone number already saved', () => {
    const list = [lead({ id: 'x', phone: '+96550012345' })];
    expect(findDuplicate(list, '+96550012345').id).toBe('x');
    expect(findDuplicate(list, '+96550012345', 'x')).toBeNull();
    expect(findDuplicate(list, null)).toBeNull();
  });

  it('builds a WhatsApp link from a saved number', () => {
    expect(whatsappLink('+96550012345')).toBe('https://wa.me/96550012345');
    expect(whatsappLink(null)).toBeNull();
  });

  it('closing and reopening a lead updates its dates and reason like the database does', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const lost = applyStageChange(lead(), 'lost', 'price', now);
    expect(lost).toMatchObject({ stage: 'lost', lost_reason: 'price', closed_at: now.toISOString() });
    const reopened = applyStageChange(lost, 'contacted', null, now);
    expect(reopened).toMatchObject({ stage: 'contacted', lost_reason: null, closed_at: null });
  });
});
