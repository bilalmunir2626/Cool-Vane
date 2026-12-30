import { describe, expect, it } from 'vitest';
import ar from '../i18n/ar.js';
import en from '../i18n/en.js';
import { accessOf } from './access.js';
import { ASK_AGAIN, deviceState, shouldAskAlerts, switchesFor, toggled } from './alerts.js';

const all = (s) => [...s.own, ...s.all, ...s.morning];

describe('the switches', () => {
  const see = (member) => switchesFor(accessOf(member), member.staff_id);
  it('a technician sees only their own jobs', () => {
    expect(see({ role: 'technician', staff_id: 's' })).toEqual({ own: ['job_new', 'job_moved', 'job_off', 'soon'], all: [], morning: ['day_jobs'] });
  });
  it('the owner sees everything about the company, and their own jobs when they are on the calendar', () => {
    expect(see({ role: 'owner' })).toEqual({ own: [], all: ['job_started', 'job_done', 'job_late', 'job_open'], morning: ['day_jobs', 'day_leads', 'day_invoices', 'day_parts'] });
    expect(see({ role: 'owner', staff_id: 's' }).own).toHaveLength(4);
  });
  it('the office sees only what is open for them', () => {
    expect(see({ role: 'office', sections: ['leads', 'customers'] })).toEqual({ own: [], all: [], morning: ['day_leads'] });
    expect(all(see({ role: 'office', sections: ['parts'] }))).toEqual(['day_parts']);
    expect(all(see({ role: 'office', sections: ['expenses'] }))).toEqual([]);
  });
  it('all have a name in both languages', () => {
    for (const key of all(see({ role: 'owner', staff_id: 's' }))) {
      expect(en.alerts.kinds[key]).toBeTruthy();
      expect(ar.alerts.kinds[key]).toBeTruthy();
    }
  });
  it('go on and off', () => {
    expect(toggled([], 'soon')).toEqual(['soon']);
    expect(toggled(['soon', 'job_new'], 'soon')).toEqual(['job_new']);
  });
});

describe('what this device can do', () => {
  const state = (o) => deviceState({ supported: true, permission: 'default', system: 'android', homeScreen: false, ...o });
  it('knows', () => {
    expect(state({})).toBe('ready');
    expect(state({ permission: 'granted' })).toBe('on');
    expect(state({ permission: 'denied' })).toBe('blocked');
    expect(state({ supported: false, system: 'iphone' })).toBe('install');
    expect(state({ supported: false, system: 'ipad' })).toBe('install');
    expect(state({ supported: false, system: 'iphone', homeScreen: true })).toBe('never');
    expect(state({ supported: false, system: 'computer' })).toBe('never');
    expect(state({ supported: false, permission: undefined, system: 'android' })).toBe('never');
  });
});

describe('the pop-up "Turn on notifications"', () => {
  const now = Date.parse('2026-12-30T09:00:00Z');
  const ask = (o) => shouldAskAlerts({ record: null, now, state: 'ready', device: false, computer: false, homeScreen: true, installAt: null, ...o });
  it('comes on the home screen, never on a computer, and not when it is on', () => {
    expect(ask({})).toBe(true);
    expect(ask({ computer: true })).toBe(false);
    expect(ask({ device: true })).toBe(false);
    for (const state of ['blocked', 'install', 'never']) expect(ask({ state })).toBe(false);
  });
  it('waits in a browser until the question about the home screen is an hour old', () => {
    expect(ask({ homeScreen: false })).toBe(false);
    expect(ask({ homeScreen: false, installAt: now - 59 * 60_000 })).toBe(false);
    expect(ask({ homeScreen: false, installAt: now - 60 * 60_000 })).toBe(true);
  });
  it('"Not now" is a no for 3 days', () => {
    expect(ask({ record: { at: now - ASK_AGAIN + 1, on: false } })).toBe(false);
    expect(ask({ record: { at: now - ASK_AGAIN, on: false } })).toBe(true);
    // It was on here, and the phone lost it: ask again.
    expect(ask({ record: { at: now - 1000, on: true } })).toBe(true);
  });
});
