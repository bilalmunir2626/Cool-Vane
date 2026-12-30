// Small pieces shared by the Expenses screens.
import { useCallback } from 'react';
import { Building2, CalendarCheck, CalendarClock, CircleEllipsis, Fuel, Hammer, HardHat, History, Laptop, Megaphone, ShieldCheck, Stamp, Tag, Truck, Wifi, Zap } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { whenItCounts } from '../../lib/expenses.js';
import { monthText } from '../../lib/months.js';
import { addDays, formatDateKey } from '../../lib/time.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useShow } from '../payroll/PayrollBits.jsx';

const ICONS = {
  rent: Building2,
  fuel: Fuel,
  vehicles: Truck,
  tools: Hammer,
  marketing: Megaphone,
  government: Stamp,
  utilities: Zap,
  telecom: Wifi,
  insurance: ShieldCheck,
  software: Laptop,
  subcontractors: HardHat,
  other: CircleEllipsis,
};
/** The picture of a category. Your own categories all have a label. */
export const categoryIcon = (category) => ICONS[category] || Tag;

export function CategoryIcon({ category, size = 19 }) {
  const Icon = categoryIcon(category);
  return (
    <span className="exp-icon" aria-hidden="true">
      <Icon size={size} strokeWidth={1.8} />
    </span>
  );
}

const pluralRules = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** "No expenses", "1 expense", "3 expenses" (Arabic has six plural forms). */
export function useExpenseCount() {
  const { t, lang } = useI18n();
  return useCallback((count) => t(`expenses.count.${count === 0 ? 'zero' : pluralRules[lang].select(count)}`, { count }), [t, lang]);
}

/** Names on screen: the category, where the ad was, and who was paid with the note. */
export function useExpenseNames() {
  const options = useCompanyOptions();
  const { label } = options;
  return {
    category: useCallback((e) => label('expense_category', e.category), [label]),
    source: useCallback((e) => (e.source ? label('lead_source', e.source) : ''), [label]),
  };
}

/** A day the way people say it: "Today", "Yesterday", "Tomorrow", or null for any other day. */
export function useDayWord(today) {
  const { t } = useI18n();
  return (day) => {
    if (day === today) return t('jobs.day.today');
    if (day === addDays(today, -1)) return t('jobs.day.yesterday');
    return day === addDays(today, 1) ? t('jobs.day.tomorrow') : null;
  };
}

/** A page of a wall calendar: month, day and weekday. When the date changes, the page turns. day: null = no date yet. */
export function DayTile({ day, className = '' }) {
  const { lang } = useI18n();
  const part = (options) => (day ? formatDateKey(day, lang, options) : '');
  return (
    <span className={`day-tile ${className}`} aria-hidden="true">
      <span className="day-tile__page" key={day || 'none'}>
        <span className="day-tile__month">{part({ month: 'short' }) || '–'}</span>
        <span className="day-tile__day">{day ? Number(day.slice(8)) : '–'}</span>
        <span className="day-tile__week">{part({ weekday: 'short' }) || '–'}</span>
      </span>
    </span>
  );
}

const WHEN_ICONS = { now: CalendarCheck, past: History, later: CalendarClock };

/** Which month's profit a date comes off, in one line. done: the expense is saved already. */
export function WhenItCounts({ day, today, done = false }) {
  const { t, lang } = useI18n();
  const { monthStart } = useAuth();
  const show = useShow();
  const { month, when } = whenItCounts(day, { startDay: monthStart, today });
  const Icon = WHEN_ICONS[when];
  return (
    <p className={`exp-when exp-when--${when}`} role={done ? undefined : 'status'} key={`${month}-${when}`}>
      <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
      <span>{t(`expenses.when.${done && when !== 'later' ? 'done' : when}`, { month: monthText(month, monthStart, lang), date: show.day(day) })}</span>
    </p>
  );
}
