// Small pieces shared by the parts of the Reports page.
import { createContext, useCallback, useContext } from 'react';
import { ArrowDown, ArrowUp, ChartColumn, Database, Equal, Lock, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button, EmptyState } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { changeFrom } from '../../lib/reports.js';
import { showValue } from '../../lib/reportTables.js';
import { useUnitShort } from '../parts/PartBits.jsx';
import { useShow } from '../payroll/PayrollBits.jsx';

/**
 * What every part of the page needs: { ctx, rangeKey, download }.
 *   ctx       { report, books, words, currency, startDay }, see reportTables.js
 *   rangeKey  the dates as one text: when they change, lists are short again and the chart is drawn anew
 *   download  (kind, make, name): saves a file. make(ctx) returns the table for it.
 */
export const ReportContext = createContext(null);
export const useReport = () => useContext(ReportContext);

/** Values the way people read them, without the currency: "1,250.000", "12.5%", "5 Dec 2026", "3 pcs". */
export function useValue() {
  const { lang } = useI18n();
  const { company } = useAuth();
  const unitShort = useUnitShort();
  const { currency } = company;
  return useCallback((type, value, unit) => showValue(type, value, { lang, currency, unit: unit ? unitShort(unit) : '' }), [lang, currency, unitShort]);
}

/** About how wide a number is, in letter sizes: "KWD 1,250.000" is 7.8 times as wide as its letters are high. */
function widthOf(text) {
  let width = 0;
  for (const sign of String(text ?? '')) {
    if (/[.,\s]/.test(sign)) width += 0.28;
    else if (/[A-Z]/.test(sign)) width += 0.8;
    else if (!/[\u200e\u200f\u061c\u2060]/.test(sign)) width += 0.65; // the others are marks that nobody sees
  }
  return width;
}

/**
 * For numbers next to each other: the width of the widest. All of them get the letter size with which that one fits
 * in its card, so they look alike and an amount in the millions never spills out (see --wide in reports.css).
 */
export const fitAll = (texts, name = '--wide') => ({ [name]: Math.max(1, ...texts.map(widthOf)).toFixed(2) });

/**
 * More or less than in the period before. The arrow says which way the number went, the colour whether that is
 * good for the profit. good: 1 when more is good (revenue), -1 when less is good (costs).
 */
export function Change({ now, before, type = 'money', good = 1 }) {
  const { t } = useI18n();
  const show = useShow();
  const value = useValue();
  const { diff, percent } = changeFrom(now, before);
  if (diff === 0) {
    return (
      <span className="rep-change">
        <Equal size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>{t('reports.compared.same')}</span>
      </span>
    );
  }
  const text = type === 'money' ? show.money(Math.abs(diff)) : value(type, Math.abs(diff));
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`rep-change rep-change--${diff * good > 0 ? 'good' : 'bad'}`} style={fitAll([text])}>
      <span className="rep-change__text" aria-hidden="true">
        <span className="rep-change__amount">
          <Icon size={14} strokeWidth={2.4} />
          <bdi className="num">{text}</bdi>
        </span>
        {Boolean(percent) && <bdi className="num rep-change__percent">({value('percent', Math.abs(percent))})</bdi>}
      </span>
      <span className="sr-only">{t(`reports.compared.${diff > 0 ? 'more' : 'less'}`, { value: text })}</span>
    </span>
  );
}

const PROBLEMS = {
  private: { icon: Lock, title: 'reports.privateTitle', text: 'reports.privateText' },
  missing: { icon: Database, title: 'reports.missingTitle', text: 'reports.missingText', again: true },
  failed: { icon: ChartColumn, title: 'reports.loadFailed', again: true },
  empty: { icon: ChartColumn, title: 'reports.empty.title', text: 'reports.empty.text' },
};

function TryAgain({ built, ...rest }) {
  const { t } = useI18n();
  return (
    <Button variant="secondary" icon={RotateCw} loading={built.retrying} onClick={built.retry} {...rest}>
      {t('common.tryAgain')}
    </Button>
  );
}

/** Why there is no report, and what to do about it. built: see useBuiltReport. */
export function ReportProblem({ built }) {
  const { t } = useI18n();
  const { icon, title, text, again } = PROBLEMS[built.problem];
  return <EmptyState icon={icon} title={t(title)} text={t(text || errorKey(built.error))} action={again && <TryAgain built={built} />} />;
}

/** Above numbers that are still the ones of before, because the latest could not be read. */
export function OldNumbers({ built }) {
  const { t } = useI18n();
  if (!built.old) return null;
  return (
    <div className="dash-alert fade-in" role="alert">
      <span>{t('dashboard.loadFailed')}</span>
      <TryAgain built={built} size="sm" />
    </div>
  );
}
