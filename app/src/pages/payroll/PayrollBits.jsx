// Small pieces shared by the Staff & Payroll screens.
import { useCallback, useId, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleMinus, Clock, Gift, HandCoins, PencilLine, Plus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { MoneyField, SelectField } from '../../components/Fields.jsx';
import { formatMoney, sumMinor } from '../../lib/money.js';
import { addMonths, formatSpan, monthLabel, monthSpan } from '../../lib/months.js';
import { payDates, paysAfterMonth, salaryOf, shareOf, typedTerms } from '../../lib/payroll.js';
import { isTechnician } from '../../lib/staff.js';
import { formatDateKey, formatMonth } from '../../lib/time.js';
import { TechAvatar } from '../dispatch/DispatchBits.jsx';

export const ITEM_ICONS = { bonus: Gift, overtime: Clock, deduction: CircleMinus, advance: HandCoins, salary: PencilLine };

const pluralRules = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** "Nobody", "1 person", "3 people" / "شخص واحد", "شخصان", "3 أشخاص" (Arabic has six plural forms). */
export function usePeopleCount() {
  const { t, lang } = useI18n();
  return useCallback((count) => t(`payroll.people.${count === 0 ? 'zero' : (pluralRules[lang] || pluralRules.en).select(count)}`, { count }), [t, lang]);
}

/** Money and dates the way these screens show them. */
export function useShow() {
  const { lang } = useI18n();
  const { company } = useAuth();
  const currency = company.currency;
  return useMemo(
    () => ({
      money: (minor) => formatMoney(minor, currency, lang),
      month: (month) => formatMonth(month, lang),
      day: (key) => formatDateKey(key, lang, { day: 'numeric', month: 'long', year: 'numeric' }),
      shortDay: (key) => formatDateKey(key, lang, { day: 'numeric', month: 'short', year: 'numeric' }),
    }),
    [currency, lang],
  );
}

/** What a failed check returned -> a function that gives the message for one box ("The most you can take off is KWD 50"). */
export function useErrorText({ errors = {}, month, limit, need }) {
  const { t } = useI18n();
  const show = useShow();
  return (key) =>
    errors[key] &&
    t(errors[key], {
      month: month ? show.month(month) : '',
      limit: limit === undefined ? '' : show.money(limit),
      need: need === undefined ? '' : show.money(need),
    });
}

/** Brings the first box with a mistake into view and puts the cursor in it. */
export function showFirstError() {
  requestAnimationFrame(() => {
    const el = [...document.querySelectorAll('.sheet .field--error')].pop();
    const first = el?.closest('form')?.querySelector('.field--error') || el;
    first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    first?.querySelector('input, textarea, select')?.focus({ preventScroll: true });
  });
}

/** Every month between two months (both included), newest first. */
export function monthsBack(from, to) {
  const out = [];
  for (let m = to; m >= from; m = addMonths(m, -1)) out.push(m);
  return out;
}

/** Month with arrows, a list to jump to any month, and its dates when it does not start on the 1st. */
export function MonthPicker({ month, from, to, current, onChange, label }) {
  const { t, lang } = useI18n();
  const { monthStart } = useAuth();
  const months = useMemo(() => monthsBack(from < month ? from : month, to > month ? to : month), [from, to, month]);
  const { span } = monthLabel(month, monthStart, lang);
  return (
    <div className="month-nav">
      <div className="month-nav__row">
        <button type="button" className="icon-btn month-nav__arrow" onClick={() => onChange(addMonths(month, -1))} disabled={month <= from} aria-label={t('payroll.month.previous')}>
          <ChevronLeft size={19} className="flip-rtl" aria-hidden="true" />
        </button>
        <select className="input month-nav__select" value={month} onChange={(e) => onChange(e.target.value)} aria-label={label || t('payroll.month.label')}>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m, lang)}
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn month-nav__arrow" onClick={() => onChange(addMonths(month, 1))} disabled={month >= to} aria-label={t('payroll.month.next')}>
          <ChevronRight size={19} className="flip-rtl" aria-hidden="true" />
        </button>
        {month !== current && (
          <button type="button" className="link-btn month-nav__now" onClick={() => onChange(current)}>
            {t('payroll.month.current')}
          </button>
        )}
      </div>
      {span && <p className="month-nav__span">{span}</p>}
    </div>
  );
}

/**
 * The job title, or what the person does in the app. A technician who was taken off the calendar
 * may have left, so that is said too: their salary goes on until payroll is stopped.
 */
export function jobTitleOf(staff, t) {
  const title = staff.job_title || t(isTechnician(staff) ? 'roles.technician' : 'roles.office');
  return isTechnician(staff) && !staff.active ? t('payroll.form.offCalendar', { title }) : title;
}

/** Avatar, name and job title. */
export function PersonCell({ staff, size = 34 }) {
  const { t } = useI18n();
  return (
    <span className="pay-person">
      <TechAvatar staff={staff} size={size} />
      <span className="pay-person__text">
        <span className="cell-strong">{staff?.name || t('payroll.unknown')}</span>
        <span className="pay-person__meta">{staff && jobTitleOf(staff, t)}</span>
      </span>
    </span>
  );
}

/**
 * A few choices as tappable cards, each with a short explanation.
 * options: [{ value, title, text?, end?, tone? }]
 */
export function ChoiceCards({ label, hint, options, value, onChange, error }) {
  const name = useId();
  return (
    <fieldset className={`field choice-field${error ? ' field--error' : ''}`}>
      {label && <legend className="field__label">{label}</legend>}
      <div className="choices">
        {options.map((o) => (
          <label key={o.value} className={`choice${value === o.value ? ' is-on' : ''}${o.tone ? ` choice--${o.tone}` : ''}`}>
            <input type="radio" className="choice__input" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="choice__text">
              <span className="choice__title">{o.title}</span>
              {o.text && <span className="field__hint">{o.text}</span>}
            </span>
            {o.end && <bdi className="choice__end num">{o.end}</bdi>}
          </label>
        ))}
      </div>
      {error ? <p className="field__error">{error}</p> : hint ? <p className="field__hint">{hint}</p> : null}
    </fieldset>
  );
}

/**
 * Basic salary, allowances, pay day and timing: the same boxes for a new person and for a raise.
 * month: the month used in the example under the pay day.
 */
export function SalaryFields({ form, set, err, month }) {
  const { t, lang } = useI18n();
  const { company, monthStart } = useAuth();
  const show = useShow();
  const currency = company.currency;
  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const typed = typedTerms(form, currency);
  const total = salaryOf(typed);
  // Most teams only have a basic salary, so the allowances stay out of the way until they are needed.
  const [opened, setOpened] = useState(false);
  const allowances = opened || Boolean(form.housing || form.transport || form.other);

  const days = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: i === 30 ? t('payroll.form.lastDay') : String(i + 1) }));
  const dates = typed.payDay > 0 ? payDates(month, typed, monthStart) : null;
  const late = dates && paysAfterMonth(typed.payDay, monthStart);

  return (
    <>
      <MoneyField label={t('payroll.form.basic')} currency={currency} value={form.basic} onChange={(e) => set('basic', e.target.value)} error={err('basic')} />
      {allowances ? (
        <div className="pay-allowances">
          <MoneyField label={t('payroll.form.housing')} extra={optional} currency={currency} value={form.housing} onChange={(e) => set('housing', e.target.value)} error={err('housing')} autoFocus={opened} />
          <MoneyField label={t('payroll.form.transport')} extra={optional} currency={currency} value={form.transport} onChange={(e) => set('transport', e.target.value)} error={err('transport')} />
          <MoneyField label={t('payroll.form.other')} extra={optional} currency={currency} value={form.other} onChange={(e) => set('other', e.target.value)} error={err('other')} />
          <p className="pay-total">
            <span>{t('payroll.form.total')}</span>
            <bdi className="num">{show.money(total)}</bdi>
          </p>
        </div>
      ) : (
        <button type="button" className="link-btn pay-more" onClick={() => setOpened(true)}>
          <Plus size={16} aria-hidden="true" />
          {t('payroll.form.addAllowances')}
        </button>
      )}
      <SelectField label={t('payroll.form.payDay')} options={days} placeholder={t('payroll.form.payDayPick')} value={form.payDay} onChange={(e) => set('payDay', e.target.value)} error={err('payDay')} />
      <ChoiceCards
        label={t('payroll.form.timing')}
        value={form.timing}
        onChange={(v) => set('timing', v)}
        error={err('timing')}
        options={[
          { value: 'same', title: t('payroll.timing.same'), text: t('payroll.timing.sameHint') },
          { value: 'next', title: t('payroll.timing.next'), text: t('payroll.timing.nextHint') },
        ]}
      />
      {dates && (
        <p className="pay-example">
          {t(dates.off === dates.payOn ? 'payroll.form.example' : 'payroll.form.exampleLater', { month: formatMonth(month, lang), off: show.day(dates.off), pay: show.day(dates.payOn) })}
          {late && ` ${t('payroll.form.paysAfterMonth', { span: formatSpan(monthSpan(month, monthStart), lang) })}`}
        </p>
      )}
    </>
  );
}

/** How much a partly worked month is paid: the full salary, by days worked, or another amount. */
export function PartChoice({ label, hint, choice, typed, onChoice, onTyped, normal, share, choiceError, amountError }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const show = useShow();
  const options = [{ value: 'full', title: t('payroll.part.full'), end: show.money(normal) }];
  if (share) options.push({ value: 'part', title: t('payroll.part.days', { worked: share.worked, days: share.days }), end: show.money(shareOf(normal, share)) });
  options.push({ value: 'other', title: t('payroll.part.other') });
  return (
    <div className="pay-part">
      <ChoiceCards label={label} hint={hint} options={options} value={choice} onChange={onChoice} error={choiceError} />
      {choice === 'other' && <MoneyField label={t('payroll.part.amount')} currency={company.currency} value={typed} onChange={(e) => onTyped(e.target.value)} error={amountError} autoFocus />}
    </div>
  );
}

/** The months whose profit a change touches, with how much each one goes up or down (see changedMonths). */
export function ProfitChanges({ changes, title, limit = 6 }) {
  const { t } = useI18n();
  const show = useShow();
  if (changes.length === 0) return null;
  const effect = (c) => c.from - c.to; // less salary = more profit
  // Written like a negative amount with its own sign, so the sign is in the right place in Arabic too.
  const signed = (v) => show.money(-Math.abs(v)).replace('-', v < 0 ? '−' : '+');
  const total = sumMinor(changes.map(effect));
  // Newest first: those are the months people look at.
  const rows = [...changes].reverse().slice(0, limit);
  const more = changes.length - rows.length;
  const amount = (v) => (
    <dd className={`num${v === 0 ? '' : v < 0 ? ' is-less' : ' is-more'}`}>
      <bdi>{signed(v)}</bdi>
    </dd>
  );
  return (
    <div className="pay-changes" role="status">
      <p className="pay-changes__title">{title || t('payroll.changes.title')}</p>
      <dl className="pay-changes__list">
        {rows.map((c) => (
          <div key={c.month}>
            <dt>{show.month(c.month)}</dt>
            {amount(effect(c))}
          </div>
        ))}
        {more > 0 && (
          <div>
            <dt>{t('payroll.changes.more', { count: more })}</dt>
            {amount(sumMinor(changes.slice(0, more).map(effect)))}
          </div>
        )}
        {changes.length > 1 && (
          <div className="pay-changes__total">
            <dt>{t('payroll.changes.total')}</dt>
            {amount(total)}
          </div>
        )}
      </dl>
    </div>
  );
}

/** One-month records that a change would delete. */
export function LostItems({ items }) {
  const { t } = useI18n();
  const show = useShow();
  if (items.length === 0) return null;
  return (
    <div className="alert alert--warn" role="status">
      <p>{t('payroll.lost.title')}</p>
      <ul className="pay-lost">
        {items.map((i) => (
          <li key={i.id}>{t('payroll.lost.row', { kind: t(`payroll.kinds.${i.kind}`), value: show.money(i.amount), month: show.month(i.month) })}</li>
        ))}
      </ul>
    </div>
  );
}
