import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { PageHeader } from '../components/Ui.jsx';
import { Button, Skeleton } from '../components/ui/index.js';
import { formatMoney, monthlyProfit } from '../lib/money.js';
import { formatMonth, todayKey } from '../lib/time.js';
import { jobStats, monthDays } from '../lib/jobs.js';
import { fetchActiveJobs, fetchCompletedJobs } from '../lib/jobsApi.js';
import { invoiceStats, jobsToInvoice, manualRevenue } from '../lib/invoices.js';
import { fetchDoneJobs, fetchInvoiceSummaries } from '../lib/invoicesApi.js';
import '../styles/jobs.css';

export default function Dashboard() {
  const { t, lang } = useI18n();
  const { company, membership, user, role, timeZone } = useAuth();
  const currency = company?.currency || 'KWD';
  const name = (membership?.full_name || user?.user_metadata?.full_name || '').split(' ')[0];
  // Money for the whole company is for the owner and admins only.
  const showMoney = role === 'owner' || role === 'admin';
  // Invoices are for the office team too (not technicians).
  const showInvoices = showMoney || role === 'office';

  // "This month" is the company's month, not the month on this user's computer.
  const { first, last } = monthDays(timeZone);
  const monthName = formatMonth(first.slice(0, 7), lang);

  const [stats, setStats] = useState(null); // null = loading
  const [bills, setBills] = useState(null); // invoice numbers, null = loading
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    setStats(null);
    setBills(null);
    try {
      const [done, active, invoices, doneJobs] = await Promise.all([
        fetchCompletedJobs(company.id, first, last),
        fetchActiveJobs(company.id),
        showInvoices ? fetchInvoiceSummaries(company.id) : null,
        showInvoices ? fetchDoneJobs(company.id) : null,
      ]);
      // Invoices made without a job are sales too (jobs' own invoices are already in the job revenue).
      const extra = invoices ? manualRevenue(invoices, { currency, first, last }) : 0;
      const js = jobStats([...done, ...active], { currency, timeZone });
      setStats({ ...js, revenue: js.revenue + extra });
      if (showInvoices) setBills({ ...invoiceStats(invoices, { currency, today: todayKey(timeZone), first, last }), toInvoice: jobsToInvoice(doneJobs).length });
    } catch {
      setFailed(true);
    }
  }, [company.id, first, last, currency, timeZone, showInvoices]);

  useEffect(() => {
    load();
  }, [load]);

  // Revenue and parts come from jobs marked Done this month. Payroll and expenses arrive with their sections.
  const month = { revenue: stats?.revenue ?? 0, parts: stats?.parts ?? 0, payroll: 0, marketing: 0, otherExpenses: 0 };
  const profit = monthlyProfit(month);

  const rows = [
    ['revenue', month.revenue, false],
    ['parts', month.parts, true],
    ['payroll', month.payroll, true],
    ['marketing', month.marketing, true],
    ['otherExpenses', month.otherExpenses, true],
  ];
  const value = (v) => (stats ? <bdi>{formatMoney(v, currency, lang)}</bdi> : <Skeleton width={90} height={14} />);

  const jobTiles = [
    ['today', stats?.today, stats?.late ? 'red' : stats?.today ? 'amber' : null, stats?.late ? t('dashboard.jobs.late', { count: stats.late }) : null],
    ['inProgress', stats?.count.in_progress, null, null],
    ['done', stats?.completedThisMonth, stats?.completedThisMonth ? 'green' : null, null],
  ];

  return (
    <>
      <PageHeader title={name ? t('dashboard.welcome', { name }) : t('dashboard.welcomeNoName')} subtitle={company?.name} />

      {failed && (
        <div className="dash-alert fade-in" role="alert">
          <span>{t('dashboard.loadFailed')}</span>
          <Button size="sm" variant="secondary" icon={RotateCw} onClick={load}>
            {t('common.tryAgain')}
          </Button>
        </div>
      )}

      <div className="dash-grid">
        {showMoney && (
          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">{t('dashboard.thisMonth')}</h2>
              <span className="panel__meta">{monthName}</span>
            </div>
            <dl className="ledger">
              {rows.map(([key, v, minus]) => (
                <div className="ledger__row" key={key}>
                  <dt>{t(`dashboard.${key}`)}</dt>
                  <dd className="num">
                    {minus && stats && <span className="ledger__sign">−</span>}
                    {value(v)}
                  </dd>
                </div>
              ))}
              <div className="ledger__row ledger__row--total">
                <dt>{t('dashboard.profit')}</dt>
                <dd className={`num${stats && profit < 0 ? ' num--neg' : ''}`}>{value(profit)}</dd>
              </div>
            </dl>
            <p className="panel__note">{t('dashboard.emptyNote')}</p>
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
            <div className="dash-tiles">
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
              <p className="panel__note">{t('dashboard.invoices.collected', { value: formatMoney(bills.collected, currency, lang), month: monthName })}</p>
            )}
          </section>
        )}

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
        </section>
      </div>
    </>
  );
}
