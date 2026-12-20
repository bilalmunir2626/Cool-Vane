import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, Plus, Receipt, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, DataTable, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney, toMinor } from '../../lib/money.js';
import { formatDateKey, todayKey } from '../../lib/time.js';
import { jobNumber, matchesJob, monthDays } from '../../lib/jobs.js';
import { fetchCustomers } from '../../lib/jobsApi.js';
import {
  TABS,
  filterInvoices,
  invoiceMoney,
  invoiceNumber,
  invoiceStats,
  jobsToInvoice,
  paymentState,
  sortInvoices,
  withPayments,
} from '../../lib/invoices.js';
import {
  addPayment,
  deletePayment,
  fetchDoneJobs,
  fetchInvoice,
  fetchInvoiceLines,
  fetchInvoiceSettings,
  fetchInvoices,
  fetchJobForInvoice,
  findInvoice,
  voidInvoice,
} from '../../lib/invoicesApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { usePaged } from '../../lib/usePaged.js';
import { shortDate } from '../leads/LeadBits.jsx';
import { DueLabel, StateBadge } from './InvoiceBits.jsx';
import InvoiceDetails from './InvoiceDetails.jsx';
import InvoiceForm from './InvoiceForm.jsx';
import { PaymentSheet, VoidSheet } from './InvoiceSheets.jsx';
import '../../styles/leads.css';
import '../../styles/jobs.css';
import '../../styles/invoices.css';

const REFRESH_AFTER = 60_000;

function Stat({ label, value, note, tone, active, onClick }) {
  return (
    <button type="button" className={`stat${tone ? ` stat--${tone}` : ''}${active ? ' is-active' : ''}`} onClick={onClick} aria-pressed={Boolean(active)}>
      <span className="stat__label">{label}</span>
      <span className="stat__value num">{value}</span>
      <span className="stat__note">{note}</span>
    </button>
  );
}

function StatsSkeleton() {
  return (
    <div className="stats" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div className="stat" key={i}>
          <Skeleton width={110} height={12} />
          <Skeleton width={90} height={26} radius={7} />
          <Skeleton width={130} height={12} />
        </div>
      ))}
    </div>
  );
}

export default function InvoicesPage() {
  const { t, lang } = useI18n();
  const { company, role, timeZone } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const options = useCompanyOptions();
  const currency = company.currency;
  // Invoices are for the office. Technicians can't see them (the database refuses too).
  const canEdit = role === 'owner' || role === 'admin' || role === 'office';
  const canManage = role === 'owner' || role === 'admin';

  const [invoices, setInvoices] = useState(null); // null = still loading
  const [doneJobs, setDoneJobs] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState('unpaid');
  const [query, setQuery] = useState('');
  const [freshId, setFreshId] = useState(null);

  const [form, setForm] = useState({ open: false, job: null, invoice: null, lines: null, manual: false });
  const [customers, setCustomers] = useState([]);
  const [detail, setDetail] = useState({ open: false, id: null });
  const [pay, setPay] = useState({ open: false, id: null });
  const [voidAsk, setVoidAsk] = useState({ open: false, id: null });
  const [removeAsk, setRemoveAsk] = useState({ open: false, invoice: null, payment: null, busy: false });

  const loadedAt = useRef(0);
  const { ensure: ensureOptions } = options;
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) {
        setInvoices(null);
        setLoadError(null);
      }
      try {
        const [rows, jobs, s] = await Promise.all([fetchInvoices(company.id), fetchDoneJobs(company.id), fetchInvoiceSettings(company.id), ensureOptions()]);
        loadedAt.current = Date.now();
        setInvoices(rows);
        setDoneJobs(jobs);
        setSettings(s);
        setLoadError(null);
        return { rows, jobs };
      } catch (err) {
        if (!quiet) setLoadError(errorKey(err));
        return null;
      }
    },
    [company.id, ensureOptions],
  );

  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!canEdit) return;
    load().then((r) => {
      // Open on "To invoice" when Done jobs are waiting for their invoice.
      if (r && jobsToInvoice(r.jobs).length > 0) setTab('toInvoice');
      setReady(true);
    });
  }, [load, canEdit]);

  // Someone else may have changed invoices: refresh quietly when the person comes back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > REFRESH_AFTER) load({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const toInvoice = useMemo(() => jobsToInvoice(doneJobs), [doneJobs]);

  const openNew = useCallback(
    async (job) => {
      setDetail((d) => ({ ...d, open: false }));
      setForm({ open: true, job, invoice: null, lines: null, manual: false });
    },
    [],
  );

  // "New invoice": typed by hand for a saved or new customer (no job needed).
  // The customer list is loaded first, so the form can offer them straight away.
  const [opening, setOpening] = useState(false);
  const openManual = useCallback(async () => {
    setOpening(true);
    try {
      setCustomers(await fetchCustomers(company.id));
      setDetail((d) => ({ ...d, open: false }));
      setForm({ open: true, job: null, invoice: null, lines: null, manual: true });
    } catch (err) {
      toast.error(t('invoices.loadFailed'), t(errorKey(err)));
    } finally {
      setOpening(false);
    }
  }, [company.id, toast, t]);

  // Links from other pages: /invoices?new=1&job=…  and  /invoices?invoice=…
  useEffect(() => {
    if (!ready || !invoices) return;
    const jobId = params.get('job');
    const invoiceId = params.get('invoice');
    if (params.get('new') === '1' && !jobId && !invoiceId) {
      setParams({}, { replace: true });
      openManual();
      return;
    }
    if (!(params.get('new') === '1' && jobId) && !invoiceId) return;
    setParams({}, { replace: true });
    if (invoiceId) {
      if (invoices.some((i) => i.id === invoiceId)) setDetail({ open: true, id: invoiceId });
      return;
    }
    // The job may already have an invoice (made on another screen): open that one instead.
    const existing = invoices.find((i) => i.job_id === jobId && i.status === 'issued');
    if (existing) {
      setDetail({ open: true, id: existing.id });
      return;
    }
    const known = doneJobs.find((j) => j.id === jobId);
    const start = (job) => {
      if (!job) return toast.error(t('invoices.jobGone'), t('errors.jobNotFound'));
      if (job.status !== 'completed') return toast.error(t('invoices.jobNotDoneTitle'), t('errors.invoiceJobNotDone'));
      openNew(job);
    };
    if (known) start(known);
    else fetchJobForInvoice(jobId).then(start).catch((err) => toast.error(t('invoices.jobGone'), t(errorKey(err))));
  }, [ready, invoices, doneJobs, params, setParams, openNew, openManual, toast, t]);

  const today = todayKey(timeZone);
  const { first, last } = monthDays(timeZone);
  const stats = useMemo(() => (invoices ? invoiceStats(invoices, { currency, today, first, last }) : null), [invoices, currency, today, first, last]);
  const tabCounts = useMemo(() => {
    if (!stats) return {};
    return { toInvoice: toInvoice.length, unpaid: stats.count.unpaid, overdue: stats.count.overdue, paid: stats.count.paid, void: stats.count.void, all: invoices.length };
  }, [stats, toInvoice, invoices]);

  const rows = useMemo(() => {
    if (!invoices) return [];
    if (tab === 'toInvoice') return toInvoice.filter((j) => matchesJob(j, query));
    return sortInvoices(filterInvoices(invoices, { tab, query, today, currency }), tab);
  }, [invoices, toInvoice, tab, query, today, currency]);
  const paged = usePaged(rows, { list: 'invoices', resetKey: `${tab}|${query}`, revealId: freshId });

  const replace = (row) => setInvoices((list) => (list.some((i) => i.id === row.id) ? list.map((i) => (i.id === row.id ? row : i)) : [row, ...list]));
  const detailInvoice = invoices?.find((i) => i.id === detail.id) || null;
  const payInvoice = invoices?.find((i) => i.id === pay.id) || null;
  const voidInvoiceRow = invoices?.find((i) => i.id === voidAsk.id) || null;

  // The invoice may have changed on another screen: read it again when its panel opens.
  const openInvoice = (inv) => {
    setDetail({ open: true, id: inv.id });
    fetchInvoice(inv.id).then(replace).catch(() => {});
  };

  async function openEdit(inv) {
    try {
      const [fresh, lines] = await Promise.all([fetchInvoice(inv.id), fetchInvoiceLines(inv.id)]);
      replace(fresh);
      setDetail((d) => ({ ...d, open: false }));
      setForm({ open: true, job: null, invoice: fresh, lines });
    } catch (err) {
      toast.error(t('invoices.loadFailed'), t(errorKey(err)));
    }
  }

  // Someone else changed the invoice while it was being edited: show the latest version.
  async function onConflict(inv) {
    setForm((f) => ({ ...f, open: false }));
    try {
      const fresh = await findInvoice(inv.id);
      if (fresh) {
        replace(fresh);
        setDetail({ open: true, id: fresh.id });
      }
    } catch {
      /* the list refreshes on the next visit */
    }
  }

  function onSaved(saved, isNew) {
    setForm((f) => ({ ...f, open: false }));
    replace(saved);
    // The job's charge follows the invoice: keep the "To invoice" list right.
    setDoneJobs((list) =>
      list.map((j) =>
        j.id === saved.job_id
          ? { ...j, charge: saved.subtotal, invoices: [...(j.invoices || []).filter((i) => i.id !== saved.id), { id: saved.id, number: saved.number, status: saved.status }] }
          : j,
      ),
    );
    if (isNew) {
      setFreshId(saved.id);
      setTab('unpaid');
      setQuery('');
      setDetail({ open: true, id: saved.id });
    }
  }

  async function savePayment(inv, row) {
    try {
      const saved = await addPayment(inv.id, row);
      replace(saved);
      setPay((p) => ({ ...p, open: false }));
      const money = invoiceMoney(saved, currency);
      toast.success(
        money.balance === 0 ? t('invoices.payment.paidInFull', { number: invoiceNumber(saved.number) }) : t('invoices.payment.added', { value: formatMoney(toMinor(row.amount, currency), currency, lang) }),
      );
      return true;
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      // Someone else may have added a payment meanwhile: show the latest numbers.
      fetchInvoice(inv.id).then(replace).catch(() => {});
      return false;
    }
  }

  async function confirmRemovePayment() {
    const { invoice: inv, payment } = removeAsk;
    setRemoveAsk((s) => ({ ...s, busy: true }));
    const before = inv;
    replace(withPayments(inv, (inv.payments || []).filter((p) => p.id !== payment.id), currency));
    try {
      replace(await deletePayment(inv.id, payment.id));
      setRemoveAsk({ open: false, invoice: null, payment: null, busy: false });
      toast.success(t('invoices.payment.deleted'));
    } catch (err) {
      replace(before);
      setRemoveAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function confirmVoid(inv, reason) {
    try {
      const saved = await voidInvoice(inv.id, reason);
      replace(saved);
      setDoneJobs((list) => list.map((j) => (j.id === saved.job_id ? { ...j, invoices: (j.invoices || []).map((i) => (i.id === saved.id ? { ...i, status: 'void' } : i)) } : j)));
      setVoidAsk((v) => ({ ...v, open: false }));
      toast.success(t('invoices.void.done', { number: invoiceNumber(saved.number) }));
      return true;
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      return false;
    }
  }

  if (!canEdit) {
    return (
      <>
        <PageHeader title={t('nav.invoices')} />
        <EmptyState icon={Receipt} title={t('invoices.officeOnlyTitle')} text={t('invoices.officeOnly')} />
      </>
    );
  }

  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;

  let empty;
  if (invoices && invoices.length === 0 && toInvoice.length === 0 && !query) {
    empty = (
      <EmptyState
        icon={Receipt}
        title={t('invoices.empty.title')}
        text={t('invoices.empty.text')}
        action={
          <Button variant="secondary" onClick={() => navigate('/jobs')}>
            {t('invoices.empty.openJobs')}
          </Button>
        }
      />
    );
  } else if (query) {
    empty = (
      <EmptyState
        compact
        icon={Receipt}
        title={t('invoices.empty.noMatchTitle')}
        text={t('invoices.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={() => setQuery('')}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  } else {
    empty = <EmptyState compact icon={Receipt} title={t(`invoices.empty.tab.${tab}`)} text={tab === 'toInvoice' ? t('invoices.empty.toInvoiceText') : null} />;
  }

  const invoiceColumns = [
    {
      key: 'invoice',
      header: t('invoices.columns.invoice'),
      primary: true,
      render: (i) => (
        <span className="job-cell">
          <span className="job-cell__num num">{invoiceNumber(i.number)}</span>
          <span className="cell-strong">{i.bill_name}</span>
          {i.job && <span className="job-cell__area num">{jobNumber(i.job.number)}</span>}
        </span>
      ),
    },
    { key: 'issued', header: t('invoices.columns.issued'), hideOnPhone: true, render: (i) => shortDate(i.issued_on, lang, today) },
    { key: 'due', header: t('invoices.columns.due'), render: (i) => <DueLabel inv={i} state={paymentState(i, today, currency)} today={today} /> },
    { key: 'status', header: t('invoices.columns.status'), render: (i) => <StateBadge state={paymentState(i, today, currency)} /> },
    { key: 'total', header: t('invoices.columns.total'), align: 'end', hideOnPhone: true, render: (i) => fmt(invoiceMoney(i, currency).total) },
    {
      key: 'balance',
      header: t('invoices.columns.balance'),
      align: 'end',
      render: (i) => {
        const m = invoiceMoney(i, currency);
        return <span className={m.balance > 0 ? 'cell-strong' : 'muted'}>{fmt(m.balance)}</span>;
      },
    },
  ];
  const jobColumns = [
    {
      key: 'job',
      header: t('jobs.columns.job'),
      primary: true,
      render: (j) => (
        <span className="job-cell">
          <span className="job-cell__num num">{jobNumber(j.number)}</span>
          <span className="cell-strong">{j.customer?.name}</span>
          {j.customer?.area && <span className="job-cell__area">{j.customer.area}</span>}
        </span>
      ),
    },
    { key: 'done', header: t('jobs.form.doneOn'), render: (j) => (j.done_on ? shortDate(j.done_on, lang, today) : <span className="muted">—</span>) },
    { key: 'service', header: t('jobs.columns.service'), hideOnPhone: true, render: (j) => (j.service ? options.label('service', j.service) : <span className="muted">—</span>) },
    { key: 'charge', header: t('jobs.columns.charge'), align: 'end', render: (j) => fmt(toMinor(j.charge ?? 0, currency) ?? 0) },
    {
      key: 'action',
      header: <span className="sr-only">{t('invoices.create')}</span>,
      align: 'end',
      hideOnPhone: true,
      render: (j) => (
        <Button
          size="sm"
          variant="secondary"
          icon={FilePlus2}
          onClick={(e) => {
            e.stopPropagation();
            openNew(j);
          }}
        >
          {t('invoices.create')}
        </Button>
      ),
    },
  ];

  const isJobs = tab === 'toInvoice';
  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.invoices')} subtitle={t('invoices.subtitle')}>
          <Button variant="cta" icon={Plus} loading={opening} onClick={openManual}>
            {t('invoices.add')}
          </Button>
        </PageHeader>
      </div>
      {createPortal(
        <button type="button" className="fab" onClick={openManual} disabled={opening} aria-label={t('invoices.add')}>
          <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
        </button>,
        document.body,
      )}

      {loadError ? (
        <EmptyState
          icon={Receipt}
          title={t('invoices.loadFailed')}
          text={t(loadError)}
          action={
            <Button variant="secondary" icon={RotateCw} onClick={() => load()}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : (
        <>
          {stats ? (
            <div className="stats fade-in">
              <Stat
                label={t('invoices.stats.toCollect')}
                value={fmt(stats.unpaid)}
                tone={stats.unpaid ? 'amber' : undefined}
                note={t('invoices.stats.toCollectNote', { count: stats.unpaidCount })}
                active={tab === 'unpaid'}
                onClick={() => setTab('unpaid')}
              />
              <Stat
                label={t('invoices.stats.overdue')}
                value={fmt(stats.overdue)}
                tone={stats.overdue ? 'red' : undefined}
                note={stats.overdueCount ? t('invoices.stats.overdueNote', { count: stats.overdueCount }) : t('invoices.stats.noneOverdue')}
                active={tab === 'overdue'}
                onClick={() => setTab('overdue')}
              />
              <Stat
                label={t('invoices.stats.collected')}
                value={fmt(stats.collected)}
                tone={stats.collected ? 'green' : undefined}
                note={t('invoices.stats.collectedNote', { month: formatDateKey(first, lang, { month: 'long' }) })}
                active={tab === 'paid'}
                onClick={() => setTab('paid')}
              />
              <Stat
                label={t('invoices.stats.toInvoice')}
                value={toInvoice.length}
                tone={toInvoice.length ? 'amber' : undefined}
                note={t('invoices.stats.toInvoiceNote')}
                active={tab === 'toInvoice'}
                onClick={() => setTab('toInvoice')}
              />
            </div>
          ) : (
            <StatsSkeleton />
          )}

          <div className="toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t(isJobs ? 'jobs.searchPlaceholder' : 'invoices.searchPlaceholder')} />
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label={t('invoices.tabs.label')}>
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`tabs__tab${tab === key ? ' is-active' : ''}${key === 'overdue' && stats?.overdueCount ? ' tabs__tab--alert' : ''}`}
                onClick={() => setTab(key)}
              >
                {t(`invoices.tabs.${key}`)}
                {stats && <span className="tabs__count num">{tabCounts[key]}</span>}
              </button>
            ))}
          </div>
          {isJobs && toInvoice.length > 0 && <p className="field__hint invoices-tab-hint">{t('invoices.toInvoiceHint')}</p>}
          <div className="leads-list list-top" key={tab} ref={paged.topRef}>
            <DataTable
              caption={t(`invoices.tabs.${tab}`)}
              columns={isJobs ? jobColumns : invoiceColumns}
              rows={paged.rows}
              loading={!invoices}
              onRowClick={isJobs ? openNew : openInvoice}
              empty={empty}
              rowClassName={(r) => (r.id === freshId ? 'is-fresh' : undefined)}
            />
            <Pagination paging={paged} />
          </div>
        </>
      )}

      <InvoiceForm
        open={form.open}
        job={form.job}
        invoice={form.invoice}
        lines={form.lines}
        settings={settings}
        today={today}
        manual={form.manual}
        customers={customers}
        waitingJobs={toInvoice}
        onBillJob={openNew}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={onSaved}
        onConflict={onConflict}
      />

      <InvoiceDetails
        open={detail.open && Boolean(detailInvoice)}
        invoice={detailInvoice}
        today={today}
        canEdit={canEdit}
        canManage={canManage}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onEdit={openEdit}
        onPay={(inv) => setPay({ open: true, id: inv.id })}
        onDeletePayment={(inv, payment) => setRemoveAsk({ open: true, invoice: inv, payment, busy: false })}
        onVoid={(inv) => setVoidAsk({ open: true, id: inv.id })}
        onOpenJob={(id) => navigate(`/jobs?job=${id}`)}
        onOpenCustomer={(id) => navigate(`/customers?customer=${id}`)}
      />

      <PaymentSheet open={pay.open && Boolean(payInvoice)} invoice={payInvoice} today={today} onClose={() => setPay((p) => ({ ...p, open: false }))} onSave={savePayment} />

      {canManage && <VoidSheet open={voidAsk.open && Boolean(voidInvoiceRow)} invoice={voidInvoiceRow} onClose={() => setVoidAsk((v) => ({ ...v, open: false }))} onConfirm={confirmVoid} />}

      <ConfirmDialog
        open={removeAsk.open}
        onClose={() => setRemoveAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmRemovePayment}
        loading={removeAsk.busy}
        tone="danger"
        title={t('invoices.payment.deleteTitle')}
        message={
          removeAsk.payment
            ? t('invoices.payment.deleteText', {
                value: formatMoney(toMinor(removeAsk.payment.amount, currency) ?? 0, currency, lang),
                date: formatDateKey(removeAsk.payment.paid_on, lang, { day: 'numeric', month: 'long' }),
              })
            : ''
        }
        confirmLabel={t('common.delete')}
      />
    </>
  );
}
