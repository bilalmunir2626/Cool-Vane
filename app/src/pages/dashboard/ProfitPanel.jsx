// The profit of a month, line by line. The arrows go back to earlier months: an expense dated last month
// comes off last month's profit, and this is where that is seen.
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { periodOfMonth, periodToUrl } from '../../lib/periods.js';
import { useToday } from '../../lib/useToday.js';
import RunningAmount from '../../components/RunningAmount.jsx';
import { Skeleton } from '../../components/ui/index.js';
import { MonthPicker, useShow } from '../payroll/PayrollBits.jsx';

const Waiting = () => <Skeleton width={90} height={14} />;

/**
 * numbers: see monthProfit. ready: which of them are here, { sales, payroll, expenses }.
 * month: the one on screen. from: the first one to choose. current: this month.
 */
export default function ProfitPanel({ numbers, ready, month, from, current, onMonth }) {
  const { t } = useI18n();
  const show = useShow();
  const { can, timeZone, monthStart } = useAuth();
  const today = useToday(timeZone);
  const { profit, after, later } = numbers;
  // A profit without the salaries or the expenses would be wrong, so it only shows when everything is here.
  const complete = ready.sales && ready.payroll && ready.expenses;

  const expensesOf = (category) => {
    const query = new URLSearchParams({ ...(month !== current && { month }), ...(category && { category }) }).toString();
    return `/expenses${query && `?${query}`}`;
  };
  const report = new URLSearchParams(periodToUrl(periodOfMonth(month, { today, startDay: monthStart }))).toString();
  const lines = [
    { key: 'revenue', here: ready.sales },
    { key: 'parts', here: ready.sales, minus: true },
    { key: 'payroll', here: ready.payroll, minus: true, to: can('payroll') && '/payroll' },
    { key: 'marketing', here: ready.expenses, minus: true, to: can('expenses') && expensesOf('marketing') },
    { key: 'otherExpenses', here: ready.expenses, minus: true, to: can('expenses') && expensesOf() },
  ];
  // What still comes off this month: say how much and when, so the profit is no surprise.
  const hint = ({ key, here }) => {
    const { coming, nextOn, lastOn } = later[key] || {};
    if (!here || !coming) return null;
    return t(nextOn === lastOn ? 'dashboard.moreOn' : 'dashboard.moreBy', { value: show.money(coming), date: show.shortDay(lastOn) });
  };

  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">{t('dashboard.monthTitle')}</h2>
        <Link className="panel__link" to={`/reports${report && `?${report}`}`}>
          {t('dashboard.openReport')}
        </Link>
      </div>
      <MonthPicker month={month} from={from} to={current} current={current} onChange={onMonth} />
      <dl className="ledger pay-ledger">
        {lines.map((line) => {
          const more = hint(line);
          const name = t(`dashboard.${line.key}`);
          return (
            <div className="ledger__row" key={line.key}>
              <dt>
                {line.to ? (
                  <Link className="ledger__link" to={line.to}>
                    {name}
                  </Link>
                ) : (
                  name
                )}
                {more && <span className="ledger__hint">{more}</span>}
              </dt>
              <dd className="num">
                {line.minus && line.here && <span className="ledger__sign">−</span>}
                {line.here ? <bdi>{show.money(numbers[line.key])}</bdi> : <Waiting />}
              </dd>
            </div>
          );
        })}
        <div className="ledger__row ledger__row--total">
          <dt>{t('dashboard.profit')}</dt>
          <dd className={`num${complete && profit < 0 ? ' num--neg' : ''}`}>{complete ? <RunningAmount value={profit} still /> : <Waiting />}</dd>
        </div>
      </dl>
      {complete && after !== profit && <p className="panel__note dash-after">{t('dashboard.after', { value: show.money(after).replace('-', '-\u2060') })}</p>}
      <p className="panel__note">{t('dashboard.emptyNote')}</p>
    </section>
  );
}
