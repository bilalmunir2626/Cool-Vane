import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate } from '../i18n/I18nProvider.jsx';
import { alertPath, alertText } from './alertText.js';
import { formatTime } from './dispatch.js';
import { jobNumber } from './jobs.js';
import { formatDateKey } from './time.js';

const words = (file) => {
  const text = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  return text.slice(text.indexOf('// ---- the words: start ----'), text.indexOf('// ---- the words: end ----'));
};
const job = { number: 12, customer: 'Al Salem', area: 'Salmiya', day: '2026-12-31', time: '09:00' };
const today = '2026-12-31';
const plain = (text) => text.replace(/\s/g, ' ');

describe('the words of the notifications', () => {
  it('are the same in the app and in the function "alerts"', () => {
    expect(words('./alertText.js').length).toBeGreaterThan(5000);
    expect(words('../../supabase/functions/alerts/index.ts')).toBe(words('./alertText.js'));
  });

  it('write days, times and job numbers like the rest of the app', () => {
    for (const lang of ['en', 'ar']) {
      for (let i = 0; i < 400; i += 1) {
        const day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
        expect(alertText({ kind: 'job_new', data: { day } }, lang).title).toContain(formatDateKey(day, lang, { weekday: 'short', day: 'numeric', month: 'short' }).replace(/^(\w{3}),/, '$1'));
      }
      for (let minutes = 0; minutes < 1440; minutes += 7) {
        const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        expect(plain(alertText({ kind: 'soon', data: { time } }, lang).title)).toContain(plain(formatTime(minutes, lang)));
      }
      for (const n of [1, 12, 999, 9999, 10000, 123456]) expect(alertText({ kind: 'job_done', data: { number: n } }, lang).title).toContain(jobNumber(n));
    }
  });

  it('tell a technician what they need', () => {
    const say = (kind, data, options) => alertText({ kind, data }, 'en', options);
    expect(say('job_new', job)).toEqual({ title: 'New job: Thu 31 Dec, 9:00\u00a0AM', text: 'J-0012 · Al Salem · Salmiya' });
    expect(say('job_new', job, { today }).title).toBe('New job: Today, 9:00\u00a0AM');
    expect(say('job_new', job, { today: '2026-12-30' }).title).toBe('New job: Tomorrow, 9:00\u00a0AM');
    expect(say('job_new', { number: 12, customer: 'Al Salem' }).title).toBe('New job, no date yet');
    expect(say('job_moved', { ...job, time: undefined }).title).toBe('New time: Thu 31 Dec');
    expect(say('job_moved', { number: 1, customer: 'A' }).title).toBe('This job has no date now');
    expect(say('job_off', { ...job, cancelled: true }).title).toBe('Job cancelled');
    expect(say('job_off', job)).toEqual({ title: 'Job taken off your list', text: 'J-0012 · Al Salem · Thu 31 Dec, 9:00\u00a0AM' });
    expect(say('soon', job)).toEqual({ title: 'Next job at 9:00\u00a0AM', text: 'J-0012 · Al Salem · Salmiya' });
    expect(say('my_day', { jobs: 3, day: today, time: '09:00', customer: 'Al Salem', area: 'Salmiya' })).toEqual({ title: 'You have 3 jobs today', text: 'First at 9:00\u00a0AM: Al Salem, Salmiya' });
    expect(say('my_day', { jobs: 1, day: today, time: '09:00', customer: 'Al Salem' })).toEqual({ title: 'You have 1 job today', text: 'At 9:00\u00a0AM: Al Salem' });
    expect(say('my_day', { jobs: 2, day: today, customer: 'Al Salem' }).text).toBe('Tap to see them.');
    expect(say('my_day', { jobs: 2, day: '2026-12-30' }, { today }).title).toBe('Yesterday: 2 jobs');
  });

  it('tell the office what they need', () => {
    const say = (kind, data) => alertText({ kind, data }, 'en');
    expect(say('job_started', { ...job, who: 'Ravi' })).toEqual({ title: 'J-0012 started', text: 'Ravi · Al Salem · Salmiya' });
    expect(say('job_done', { ...job, who: 'Ravi' }).title).toBe('J-0012 is done');
    expect(say('job_late', { ...job, who: 'Ravi' })).toEqual({ title: 'J-0012 is late', text: 'Planned for 9:00\u00a0AM, not started yet · Ravi · Al Salem' });
    expect(say('job_open', job)).toEqual({ title: 'New job without a technician', text: 'J-0012 · Al Salem · Thu 31 Dec, 9:00\u00a0AM' });
    expect(say('day', { jobs: 5, open: 1, leads: 1, invoices: 2, parts: 3 }).text).toBe('5 jobs, 1 without a technician · 1 follow-up due · 2 invoices overdue · 3 parts running low');
    expect(say('day', { invoices: 1 })).toEqual({ title: 'Your morning summary', text: '1 invoice overdue' });
  });

  it('count in Arabic the way Arabic does', () => {
    const title = (jobs) => alertText({ kind: 'my_day', data: { jobs, day: today } }, 'ar').title;
    expect([1, 2, 3, 10, 11, 99, 100].map(title)).toEqual(['لديك مهمة واحدة اليوم', 'لديك مهمتان اليوم', 'لديك 3 مهام اليوم', 'لديك 10 مهام اليوم', 'لديك 11 مهمة اليوم', 'لديك 99 مهمة اليوم', 'لديك 100 مهمة اليوم']);
  });

  it('never leave a hole, and keep names whole', () => {
    const kinds = ['job_new', 'job_moved', 'job_off', 'soon', 'job_started', 'job_done', 'job_late', 'job_open', 'my_day', 'day', 'test', 'something_new'];
    for (const lang of ['en', 'ar']) {
      for (const kind of kinds) {
        const { title, text } = alertText({ kind, data: { ...job, jobs: 2, who: 'Ravi' } }, lang, { app: 'CoolVane' });
        expect(title).not.toBe('');
        expect(`${title} ${text}`).not.toMatch(/[{}]|undefined|null|NaN/);
      }
    }
    expect(alertText({ kind: 'soon', data: { ...job, customer: 'Al Noor W.L.L.' } }, 'ar').text).toContain('W.L.L.\u200e');
    expect(alertText({ kind: 'soon', data: { ...job, customer: 'النور ذ.م.م.' } }, 'en').text).toContain('ذ.م.م.\u200f');
    expect(translate('ar', 'visit.signedBy', { name: 'Al Noor W.L.L.' })).toContain('W.L.L.\u200e');
  });

  it('open the right page', () => {
    expect(alertPath({ kind: 'job_new', job_id: 'x' }, true)).toBe('/?job=x');
    expect(alertPath({ kind: 'job_done', job_id: 'x' }, false)).toBe('/jobs?job=x');
    expect(alertPath({ kind: 'day' }, false)).toBe('/');
    expect(alertPath({ kind: 'my_day', job_id: 'x' }, true)).toBe('/');
  });
});
