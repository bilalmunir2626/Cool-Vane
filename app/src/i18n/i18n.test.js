import { describe, it, expect } from 'vitest';
import en from './en.js';
import ar from './ar.js';
import { inSentence, translate } from './I18nProvider.jsx';
import { CURRENCIES } from '../lib/money.js';
import { GULF_TIME_ZONES } from '../lib/time.js';
import { LOST_REASONS, SERVICES, SOURCES, STAGES } from '../lib/leads.js';
import { JOB_STATUSES } from '../lib/jobs.js';
import { PAYMENT_METHODS, STATE_TONE, TABS } from '../lib/invoices.js';
import { ITEM_KINDS, TABS as PAYROLL_TABS, TIMINGS } from '../lib/payroll.js';
import { CATEGORIES } from '../lib/expenses.js';
import { SECTION_KEYS } from '../lib/access.js';
import { PRESETS, ROLES, ROLE_TONE } from '../lib/team.js';
import { DASHBOARD, MY_JOBS, SECTIONS, SETTINGS } from '../components/nav.js';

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

  it('every lead stage, source, service, lost reason, job status and expense category has a name in both languages', () => {
    const lists = { stages: STAGES, sources: SOURCES, services: SERVICES, lostReasons: LOST_REASONS, jobStatuses: JOB_STATUSES, expenseCategories: CATEGORIES };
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

  it('every payroll tab, record kind and timing has a name in both languages', () => {
    for (const { payroll } of [en, ar]) {
      for (const tab of PAYROLL_TABS) {
        expect(payroll.tabs[tab], tab).toBeTruthy();
        expect(payroll.empty.tab[tab], tab).toBeTruthy();
      }
      for (const kind of ITEM_KINDS) {
        for (const group of [payroll.kinds, payroll.item.hints, payroll.item.notes]) expect(group[kind], kind).toBeTruthy();
        // An advance never changes the cost, so it has no short note in the list.
        expect(Boolean(payroll.short[kind]), kind).toBe(kind !== 'advance');
      }
      for (const timing of TIMINGS) expect(payroll.timing[timing] && payroll.timing[`${timing}Hint`], timing).toBeTruthy();
    }
  });

  it('every role, section and ready-made set of the Team page has a name in both languages', () => {
    for (const { roles, team } of [en, ar]) {
      for (const role of Object.keys(ROLE_TONE)) expect(roles[role], role).toBeTruthy();
      expect(Object.keys(team.roleText).sort()).toEqual([...ROLES].sort());
      expect(Object.keys(team.sections).sort()).toEqual([...SECTION_KEYS].sort());
      expect(Object.keys(team.sectionHints).sort()).toEqual([...SECTION_KEYS].sort());
      expect(Object.keys(team.presets).sort()).toEqual(Object.keys(PRESETS).sort());
    }
  });

  it('every page has a name for the menu and a short one for the bar at the bottom of a phone', () => {
    for (const { nav } of [en, ar]) {
      for (const { key } of [DASHBOARD, MY_JOBS, ...SECTIONS, SETTINGS]) {
        expect(nav[key], key).toBeTruthy();
        expect(nav.short[key], key).toBeTruthy();
      }
    }
  });

  it('the dot at the end of a name stays with the name in the other language', () => {
    const LTR = '\u200E';
    const RTL = '\u200F';
    expect(inSentence('Al Noor W.L.L.', 'ar')).toBe(`Al Noor W.L.L.${LTR}`);
    expect(inSentence('Gulf Air (Kuwait)', 'ar')).toBe(`Gulf Air (Kuwait)${LTR}`);
    expect(inSentence('شركة النور ذ.م.م.', 'en')).toBe(`شركة النور ذ.م.م.${RTL}`);
    // Nothing to fix: the same language, no dot at the end, or not a name at all.
    for (const [value, lang] of [['Al Noor W.L.L.', 'en'], ['شركة النور ذ.م.م.', 'ar'], ['Al Noor', 'ar'], ['شركة النور', 'en'], ['12.5', 'ar'], ['', 'ar'], [3, 'ar'], [undefined, 'en']]) {
      expect(inSentence(value, lang), `${value} ${lang}`).toBe(value);
    }
    expect(translate('ar', 'join.title', { company: 'Al Noor W.L.L.' })).toContain(`Al Noor W.L.L.${LTR}`);
    expect(translate('en', 'join.title', { company: 'Al Noor W.L.L.' })).not.toContain(LTR);
    expect(translate('en', 'common.addedBy', { name: 'Sara' })).not.toContain('undefined');
  });

  it('counts of days, people, expenses and jobs have every plural form (Arabic has six)', () => {
    const forms = ['zero', 'one', 'two', 'few', 'many', 'other'];
    for (const dict of [en, ar]) for (const group of [dict.invoices.days, dict.payroll.people, dict.expenses.count, dict.team.turnOff.jobs]) expect(Object.keys(group).sort()).toEqual([...forms].sort());
    const rules = new Intl.PluralRules('ar');
    expect([0, 1, 2, 7, 15, 100].map((n) => rules.select(n))).toEqual(forms);
  });
});
