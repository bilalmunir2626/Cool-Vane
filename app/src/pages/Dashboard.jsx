// The first page: the company's numbers. Each person sees the panels of the sections that are open for them:
// the month's profit with Reports, money still to collect with Invoices, today's work with Jobs.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { PageHeader } from '../components/Ui.jsx';
import { Button, Skeleton } from '../components/ui/index.js';
import { formatMoney } from '../lib/money.js';
import { addMonths, companyMonth, monthFrom, monthText } from '../lib/months.js';
import { firstMonthWithMoney, monthProfit } from '../lib/profit.js';
import { FIRST_DAY } from '../lib/expenses.js';
import { useExpenses } from '../lib/useExpenses.js';
import { usePayroll } from '../lib/usePayroll.js';
import { jobStats } from '../lib/jobs.js';
import { fetchActiveJobs, fetchCompletedJobs } from '../lib/jobsApi.js';
import { invoiceStats, jobsToInvoice } from '../lib/invoices.js';
import { fetchDoneJobs, fetchInvoiceSummaries } from '../lib/invoicesApi.js';
import { partStats, partsMoney } from '../lib/parts.js';
import { fetchStockOuts } from '../lib/partsApi.js';
import { useParts } from '../lib/useParts.js';
import { useToday } from '../lib/useToday.js';
import ProfitPanel from './dashboard/ProfitPanel.jsx';

const REFRESH_AFTER = 60_000;

export default function Dashboard() {
  const { t, lang } = useI18n();
  const { company, membership, user, can, isAdmin, timeZone, monthStart } = useAuth();
  const currency = company?.currency || 'KWD';
  const name = (membership?.full_name || user?.user_metadata?.full_name || '').split(' ')[0];
  const showProfit = can('reports'); // the profit of the whole company: private
  const showInvoices = can('invoices');
  const showJobs = can('jobs');

  // "This month" is the company's month, not the month on this user's computer.
  useToday(timeZone); // left open overnight: the page moves on to the new day
  const { month: thisMonth, first, last, today } = companyMonth(timeZone, monthStart);

  // The profit can also be of an earlier month. It is in the address, so a saved expense can link to its month.
  const [params, setParams] = useSearchParams();
  const profitMonth = monthFrom(params.get('month'), thisMonth);
  const setProfitMonth = (month) => setParams(month === thisMonth ? {} : { month }, { replace: true });

  // Salaries come off by themselves on their pay day, expenses on their date. Both keep their own copy
  // and their own error. They are only read for people who see the profit.
  const payroll = usePayroll({ enabled: showProfit });
  const expenses = useExpenses(profitMonth, profitMonth, { enabled: showProfit });
  // One month further back is read ahead, so the arrow shows it at once.
  useExpenses(addMonths(profitMonth, -1), addMonths(profitMonth, -1), { enabled: showProfit });

  // Jobs, invoices and stock taken out, of all months: another month is then only another sum. null = loading.
  const [data, setData] = useState(null);
  // The parts list (for the low stock line). Shared with the job form, so it loads once.
  const catalog = useParts({ enabled: showProfit });
  const lowParts = catalog.ready ? partStats(catalog.items, currency) : null;
  const [failed, setFailed] = useState(false);
  const loadedAt = useRef(0);
  const latest = useRef(0);
  // quiet: the numbers on screen stay until the new ones are here.
  const load = useCallback(async ({ quiet = false } = {}) => {
    loadedAt.current = Date.now();
    latest.current += 1;
    const run = latest.current;
    if (!quiet) {
      setFailed(false);
      setData(null);
    }
    const sales = showProfit || showInvoices;
    try {
      const [active, done, invoices, outs] = await Promise.all([
        showJobs ? fetchActiveJobs(company.id) : [],
        sales ? fetchDoneJobs(company.id) : fetchCompletedJobs(company.id, first, last),
        sales ? fetchInvoiceSummaries(company.id) : null,
        showProfit ? fetchStockOuts(company.id, FIRST_DAY, last) : null,
      ]);
      if (run !== latest.current) return; // a newer load (of a new month, for example) is on its way
      setData({ active, done, invoices, outs });
      setFailed(false);
    } catch {
      if (run === latest.current) setFailed(true);
    }
  }, [company.id, first, last, showInvoices, showJobs, showProfit]);

  const reloadPayroll = payroll.reload;
  const reloadExpenses = expenses.reload;
  useEffect(() => {
    load();
    reloadPayroll(); // expenses that were read a while ago are read again by useExpenses itself
  }, [load, reloadPayroll]);
  const refresh = useCallback(
    (options) => {
      load(options);
      reloadPayroll();
      reloadExpenses();
    },
    [load, reloadPayroll, reloadExpenses],
  );
  // Back on this tab after a while: fetch the latest numbers.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current >= REFRESH_AFTER) refresh({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  // ---------- This month (today is there so the numbers move on at midnight) ----------
  const stats = useMemo(() => data && jobStats([...data.done, ...data.active], { currency, timeZone, monthStart }), [data, currency, timeZone, monthStart, today]);
  const bills = useMemo(
    () => data?.invoices && { ...invoiceStats(data.invoices, { currency, today, first, last }), toInvoice: jobsToInvoice(data.done).length },
    [data, currency, today, first, last],
  );
  const partsMonth = useMemo(
    () => data?.outs && partsMoney({ jobs: data.done, invoices: data.invoices, outs: data.outs }, { currency, first, last }),
    [data, currency, first, last],
  );

  // ---------- The profit of the month that was chosen ----------
  const profit = useMemo(
    () =>
      monthProfit(
        { jobs: data?.done, invoices: data?.invoices || [], outs: data?.outs || [], people: payroll.people, expenses: expenses.items },
        profitMonth,
        { currency, startDay: monthStart, today },
      ),
    [data, payroll.people, expenses.items, profitMonth, currency, monthStart, today],
  );
  const firstMonth = useMemo(
    () => data?.invoices && firstMonthWithMoney({ jobs: data.done, invoices: data.invoices, outs: data.outs || [], people: payroll.people, firstExpense: expenses.dates.first }, monthStart),
    [data, payroll.people, expenses.dates.first, monthStart],
  );
  const broken = failed || (showProfit && Boolean(payroll.error || expenses.error));

  const partsValue = (v) => (partsMonth ? <bdi>{formatMoney(v, currency, lang)}</bdi> : <Skeleton width={90} height={14} />);

  const jobTiles = [
    ['today', stats?.today, stats?.late ? 'red' : stats?.today ? 'amber' : null, stats?.late ? t('dashboard.jobs.late', { count: stats.late }) : null],
    ['inProgress', stats?.count.in_progress, null, null],
    ['done', stats?.completedThisMonth, stats?.completedThisMonth ? 'green' : null, null],
  ];

  return (
    <>
      <PageHeader title={name ? t('dashboard.welcome', { name }) : t('dashboard.welcomeNoName')} subtitle={company?.name} />

      {broken && (
        <div className="dash-alert fade-in" role="alert">
          <span>{t('dashboard.loadFailed')}</span>
          <Button size="sm" variant="secondary" icon={RotateCw} onClick={() => refresh()}>
            {t('common.tryAgain')}
          </Button>
        </div>
      )}

      <div className="dash-grid">
        {showProfit && (
          <ProfitPanel
            numbers={profit}
            ready={{ sales: Boolean(data), payroll: payroll.ready, expenses: expenses.ready }}
            month={profitMonth}
            from={firstMonth && firstMonth < thisMonth ? firstMonth : thisMonth}
            current={thisMonth}
            onMonth={setProfitMonth}
          />
        )}

        {showProfit && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">{t('dashboard.partsMoney.title')}</h2>
              {can('parts') && (
                <Link className="panel__link" to="/parts">
                  {t('dashboard.partsMoney.open')}
                </Link>
              )}
            </div>
            <p className="parts-money__lead">{t('dashboard.partsMoney.lead', { month: monthText(thisMonth, monthStart, lang) })}</p>
            <dl className="ledger pay-ledger">
              <div className="ledger__row">
                <dt>{t('dashboard.partsMoney.sold')}</dt>
                <dd className="num">{partsValue(partsMonth?.sold)}</dd>
              </div>
              <div className="ledger__row">
                <dt>{t('dashboard.partsMoney.soldCost')}</dt>
                <dd className="num">
                  {partsMonth && <span className="ledger__sign">−</span>}
                  {partsValue(partsMonth?.soldCost)}
                </dd>
              </div>
              {partsMonth?.outCost > 0 && (
                <div className="ledger__row">
                  <dt>{t('dashboard.partsMoney.outCost')}</dt>
                  <dd className="num">
                    <span className="ledger__sign">−</span>
                    {partsValue(partsMonth.outCost)}
                  </dd>
                </div>
              )}
              <div className="ledger__row ledger__row--total">
                <dt>{t('dashboard.partsMoney.profit')}</dt>
                <dd className={`num${partsMonth && partsMonth.profit < 0 ? ' num--neg' : ''}`}>{partsValue(partsMonth?.profit)}</dd>
              </div>
            </dl>
            {partsMonth && partsMonth.sold === 0 && partsMonth.outCost === 0 && <p className="panel__note">{t('dashboard.partsMoney.none')}</p>}
            {partsMonth && partsMonth.inService > 0 && (
              <p className="panel__note">{t('dashboard.partsMoney.inService', { value: formatMoney(partsMonth.inService, currency, lang) })}</p>
            )}
            {can('parts') && lowParts && lowParts.low + lowParts.out > 0 && (
              <p className="panel__note">
                <Link to="/parts">{t('dashboard.partsMoney.lowStock', { count: lowParts.low + lowParts.out })}</Link>
              </p>
            )}
          </section>
        )}

        {showInvoices && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">{t('dashboard.invoices.title')}</h2>
              <Link className="panel__link" to="/invoices">
                {t('dashboard.invoices.open')}
              </Link>
            </div>
            <div className="dash-tiles dash-tiles--money">
              {[
                ['toCollect', bills && <bdi>{formatMoney(bills.unpaid, currency, lang)}</bdi>, null, bills?.unpaidCount ? t('invoices.stats.toCollectNote', { count: bills.unpaidCount }) : null],
                ['overdue', bills && <bdi>{formatMoney(bills.overdue, currency, lang)}</bdi>, bills?.overdue ? 'red' : null, bills?.overdueCount ? t('invoices.stats.overdueNote', { count: bills.overdueCount }) : null],
                ['toInvoice', bills?.toInvoice, bills?.toInvoice ? 'amber' : null, null],
              ].map(([key, v, tone, note]) => (
                <Link key={key} to="/invoices" className={`dash-tile dash-tile--money${tone ? ` dash-tile--${tone}` : ''}`}>
                  <span className="dash-tile__label">{t(`dashboard.invoices.${key}`)}</span>
                  <span className="dash-tile__value num">{bills ? v : <Skeleton width={56} height={24} radius={6} />}</span>
                  {note && <span className="dash-tile__note dash-tile__note--muted">{note}</span>}
                </Link>
              ))}
            </div>
            {bills && (
              <p className="panel__note">{t('dashboard.invoices.collected', { value: formatMoney(bills.collected, currency, lang), month: monthText(thisMonth, monthStart, lang) })}</p>
            )}
          </section>
        )}

        {showJobs && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">{t('dashboard.jobs.title')}</h2>
              <Link className="panel__link" to="/jobs">
                {t('dashboard.jobs.open')}
              </Link>
            </div>
            <div className="dash-tiles">
              {jobTiles.map(([key, n, tone, note]) => (
                <Link key={key} to="/jobs" className={`dash-tile${tone ? ` dash-tile--${tone}` : ''}`}>
                  <span className="dash-tile__label">{t(`dashboard.jobs.${key}`)}</span>
                  <span className="dash-tile__value num">{stats ? n : <Skeleton width={36} height={24} radius={6} />}</span>
                  {note && <span className="dash-tile__note">{note}</span>}
                </Link>
              ))}
            </div>
            {isAdmin && (
              <>
                <h3 className="dash-sub">{t('dashboard.nextTitle')}</h3>
                <ol className="steps dash-steps">
                  <li>
                    <Link to="/leads">{t('dashboard.next1')}</Link>
                  </li>
                  <li>
                    <Link to="/jobs">{t('dashboard.next2')}</Link>
                  </li>
                  <li>
                    <Link to="/jobs">{t('dashboard.next3')}</Link>
                  </li>
                </ol>
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
