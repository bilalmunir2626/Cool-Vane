import { describe, it, expect } from 'vitest';
import en from './en.js';
import ar from './ar.js';
import { CURRENCIES } from '../lib/money.js';
import { GULF_TIME_ZONES } from '../lib/time.js';
import { LOST_REASONS, SERVICES, SOURCES, STAGES } from '../lib/leads.js';
import { JOB_STATUSES } from '../lib/jobs.js';
import { PAYMENT_METHODS, STATE_TONE, TABS } from '../lib/invoices.js';

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]],
  );
}

const enMap = new Map(flatten(en));
const arMap = new Map(flatten(ar));

// Values that are the same in both languages on purpose.
const SAME_ON_PURPOSE = new Set(['lang.en', 'lang.ar', 'auth.emailPlaceholder']);
const HAS_ARABIC = /[؀-ۿ]/;

describe('translations', () => {
  it('English and Arabic have exactly the same keys', () => {
    expect([...arMap.keys()].sort()).toEqual([...enMap.keys()].sort());
  });

  it('no Arabic text is empty or left in English', () => {
    for (const [key, value] of arMap) {
      expect(value.trim(), key).not.toBe('');
      if (SAME_ON_PURPOSE.has(key) || key === 'lang.switchTo') continue;
      expect(HAS_ARABIC.test(value), `${key} should be Arabic`).toBe(true);
    }
  });

  it('placeholders like {name} match in both languages', () => {
    const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
    for (const [key, value] of enMap) {
      expect(vars(arMap.get(key)), key).toBe(vars(value));
    }
  });

  it('every currency the app offers has a name in both languages', () => {
    for (const code of Object.keys(CURRENCIES)) {
      expect(enMap.has(`currencies.${code}`), code).toBe(true);
      expect(arMap.has(`currencies.${code}`), code).toBe(true);
    }
  });

  it('every Gulf time zone has a name in both languages', () => {
    for (const tz of GULF_TIME_ZONES) {
      expect(en.timeZoneNames[tz], tz).toBeTruthy();
      expect(ar.timeZoneNames[tz], tz).toBeTruthy();
    }
  });

  it('every lead stage, source, service, lost reason and job status has a name in both languages', () => {
    const lists = { stages: STAGES, sources: SOURCES, services: SERVICES, lostReasons: LOST_REASONS, jobStatuses: JOB_STATUSES };
    for (const [group, keys] of Object.entries(lists)) {
      for (const key of keys) {
        expect(en[group][key], `${group}.${key}`).toBeTruthy();
        expect(ar[group][key], `${group}.${key}`).toBeTruthy();
      }
      expect(Object.keys(en[group]).sort(), group).toEqual([...keys].sort());
    }
  });

  it('every invoice state, tab and payment method has a name in both languages', () => {
    for (const dict of [en, ar]) {
      expect(Object.keys(dict.invoiceStates).sort()).toEqual(Object.keys(STATE_TONE).sort());
      for (const tab of TABS) {
        expect(dict.invoices.tabs[tab], tab).toBeTruthy();
        expect(dict.invoices.empty.tab[tab], tab).toBeTruthy();
      }
      for (const m of PAYMENT_METHODS) expect(dict.invoices.methods[m], m).toBeTruthy();
    }
  });

  it('day counts have every plural form (Arabic has six)', () => {
    const forms = ['zero', 'one', 'two', 'few', 'many', 'other'];
    for (const dict of [en, ar]) expect(Object.keys(dict.invoices.days).sort()).toEqual([...forms].sort());
    const rules = new Intl.PluralRules('ar');
    expect([0, 1, 2, 7, 15, 100].map((n) => rules.select(n))).toEqual(forms);
  });
});
