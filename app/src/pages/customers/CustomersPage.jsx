import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RotateCw, Users } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, DataTable, EmptyState, Pagination, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatPhone } from '../../lib/countries.js';
import { formatMoney } from '../../lib/money.js';
import { todayKey } from '../../lib/time.js';
import { customerTotals, matchesCustomer } from '../../lib/jobs.js';
import { deleteCustomer, fetchCustomers, fetchJobSummaries } from '../../lib/jobsApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { usePaged } from '../../lib/usePaged.js';
import { shortDate } from '../leads/LeadBits.jsx';
import CustomerDetails from './CustomerDetails.jsx';
import CustomerForm from './CustomerForm.jsx';
import '../../styles/leads.css';
import '../../styles/jobs.css';

const REFRESH_AFTER = 60_000;
const SORTS = ['name', 'recent', 'spent'];

export default function CustomersPage() {
  const { t, lang } = useI18n();
  const { company, role, timeZone } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { ensure: ensureOptions } = useCompanyOptions();
  const currency = company.currency;
  const canEdit = role === 'owner' || role === 'admin' || role === 'office';
  const canDelete = role === 'owner' || role === 'admin';
  const showMoney = canEdit;

  const [customers, setCustomers] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [freshId, setFreshId] = useState(null);
  const [form, setForm] = useState({ open: false, customer: null });
  const [detail, setDetail] = useState({ open: false, id: null });
  const [deleteAsk, setDeleteAsk] = useState({ open: false, customer: null, busy: false });

  const loadedAt = useRef(0);
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) {
        setCustomers(null);
        setLoadError(null);
      }
      try {
        const [people, list] = await Promise.all([fetchCustomers(company.id), fetchJobSummaries(company.id), ensureOptions()]);
        loadedAt.current = Date.now();
        setCustomers(people);
        setJobs(list);
        setLoadError(null);
      } catch (err) {
        if (!quiet) setLoadError(errorKey(err));
      }
    },
    [company.id, ensureOptions],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > REFRESH_AFTER) load({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // Link from a job: /customers?customer=…
  useEffect(() => {
    const id = params.get('customer');
    if (!id || !customers) return;
    setParams({}, { replace: true });
    if (customers.some((c) => c.id === id)) setDetail({ open: true, id });
  }, [params, setParams, customers]);

  const openAdd = useCallback(() => setForm({ open: true, customer: null }), []);
  const anyPanelOpen = form.open || detail.open || deleteAsk.open;
  useEffect(() => {
    if (!canEdit) return undefined;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, anyPanelOpen, openAdd]);

  const today = todayKey(timeZone);
  const totals = useMemo(() => customerTotals(jobs, currency), [jobs, currency]);
  const rows = useMemo(() => {
    if (!customers) return [];
    const list = customers.filter((c) => matchesCustomer(c, query));
    const tot = (c) => totals.get(c.id) || { jobs: 0, spent: 0, lastVisit: null };
    const byName = (a, b) => a.name.localeCompare(b.name, lang);
    if (sort === 'recent') return list.sort((a, b) => (tot(b).lastVisit || '').localeCompare(tot(a).lastVisit || '') || byName(a, b));
    if (sort === 'spent') return list.sort((a, b) => tot(b).spent - tot(a).spent || byName(a, b));
    return list.sort(byName);
  }, [customers, query, sort, totals, lang]);
  // Search and sort work on every customer; then one page is shown.
  const paged = usePaged(rows, { list: 'customers', resetKey: `${query}|${sort}`, revealId: freshId });

  const detailCustomer = customers?.find((c) => c.id === detail.id) || null;
  const detailJobs = useMemo(() => (detail.id ? jobs.filter((j) => j.customer_id === detail.id) : []), [jobs, detail.id]);

  function onSaved(row, isNew) {
    setForm((f) => ({ ...f, open: false }));
    if (isNew) {
      setCustomers((list) => [row, ...list]);
      setFreshId(row.id);
      setQuery('');
      setDetail({ open: true, id: row.id });
    } else {
      setCustomers((list) => list.map((c) => (c.id === row.id ? row : c)));
    }
  }

  async function confirmDelete() {
    const customer = deleteAsk.customer;
    setDeleteAsk((s) => ({ ...s, busy: true }));
    try {
      await deleteCustomer(customer.id);
      setCustomers((list) => list.filter((c) => c.id !== customer.id));
      setDeleteAsk({ open: false, customer, busy: false });
      setDetail((d) => ({ ...d, open: false }));
      toast.success(t('customers.deleted'));
    } catch (err) {
      setDeleteAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  let empty;
  if (customers && customers.length === 0) {
    empty = (
      <EmptyState
        icon={Users}
        title={t('customers.empty.title')}
        text={t('customers.empty.text')}
        action={
          canEdit && (
            <Button icon={Plus} onClick={openAdd}>
              {t('customers.add')}
            </Button>
          )
        }
      />
    );
  } else {
    empty = (
      <EmptyState
        compact
        icon={Users}
        title={t('customers.empty.noMatchTitle')}
        text={t('leads.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={() => setQuery('')}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  }

  const columns = [
    {
      key: 'name',
      header: t('customers.columns.name'),
      primary: true,
      render: (c) => (
        <span className="lead-name">
          <span className="cell-strong">{c.name}</span>
          {c.phone && (
            <bdi dir="ltr" className="lead-name__phone">
              {formatPhone(c.phone)}
            </bdi>
          )}
        </span>
      ),
    },
    { key: 'area', header: t('leads.fields.area'), render: (c) => c.area || <span className="muted">—</span> },
    {
      key: 'jobs',
      header: t('customers.columns.jobs'),
      render: (c) => {
        const s = totals.get(c.id);
        if (!s) return <span className="muted">0</span>;
        return (
          <span className="num">
            {s.jobs}
            {s.open > 0 && <span className="muted"> · {t('customers.openJobs', { count: s.open })}</span>}
          </span>
        );
      },
    },
    {
      key: 'lastVisit',
      header: t('customers.columns.lastVisit'),
      hideOnPhone: true,
      render: (c) => {
        const last = totals.get(c.id)?.lastVisit;
        return last ? shortDate(last, lang, today) : <span className="muted">—</span>;
      },
    },
  ];
  if (showMoney) {
    columns.push({
      key: 'spent',
      header: t('customers.columns.spent'),
      align: 'end',
      hideOnPhone: true,
      render: (c) => <bdi>{formatMoney(totals.get(c.id)?.spent || 0, currency, lang)}</bdi>,
    });
  }

  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.customers')} subtitle={t('customers.subtitle')}>
          {canEdit && (
            <Button variant="cta" icon={Plus} onClick={openAdd} title={t('customers.shortcut')} aria-keyshortcuts="n">
              {t('customers.add')}
            </Button>
          )}
        </PageHeader>
      </div>
      {canEdit &&
        createPortal(
          <button type="button" className="fab" onClick={openAdd} aria-label={t('customers.add')}>
            <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>,
          document.body,
        )}

      {loadError ? (
        <EmptyState
          icon={Users}
          title={t('customers.loadFailed')}
          text={t(loadError)}
          action={
            <Button variant="secondary" icon={RotateCw} onClick={() => load()}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t('leads.searchPlaceholder')} />
            </div>
            <select className="input leads-toolbar__source" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('customers.sort.label')}>
              {SORTS.filter((s) => showMoney || s !== 'spent').map((s) => (
                <option key={s} value={s}>
                  {t(`customers.sort.${s}`)}
                </option>
              ))}
            </select>
            {customers && customers.length > 0 && (
              <span className="toolbar__count muted">{t('customers.count', { count: customers.length })}</span>
            )}
          </div>
          <div className="leads-list list-top" ref={paged.topRef}>
            <DataTable
              caption={t('nav.customers')}
              columns={columns}
              rows={paged.rows}
              loading={!customers}
              onRowClick={(c) => setDetail({ open: true, id: c.id })}
              empty={empty}
              rowClassName={(c) => (c.id === freshId ? 'is-fresh' : undefined)}
            />
            <Pagination paging={paged} />
          </div>
        </>
      )}

      {canEdit && (
        <CustomerForm
          open={form.open}
          customer={form.customer}
          customers={customers || []}
          onClose={() => setForm((f) => ({ ...f, open: false }))}
          onSaved={onSaved}
          onOpenCustomer={(id) => {
            setForm((f) => ({ ...f, open: false }));
            setDetail({ open: true, id });
          }}
        />
      )}

      <CustomerDetails
        open={detail.open && Boolean(detailCustomer)}
        customer={detailCustomer}
        jobs={detailJobs}
        totals={detail.id ? totals.get(detail.id) : null}
        today={today}
        canEdit={canEdit}
        canDelete={canDelete}
        showMoney={showMoney}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onEdit={(customer) => {
          setDetail((d) => ({ ...d, open: false }));
          setForm({ open: true, customer });
        }}
        onDelete={(customer) => setDeleteAsk({ open: true, customer, busy: false })}
        onNewJob={(customer) => navigate(`/jobs?new=1&customer=${customer.id}`)}
        onOpenJob={(job) => navigate(`/jobs?job=${job.id}`)}
      />

      <ConfirmDialog
        open={deleteAsk.open}
        onClose={() => setDeleteAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDelete}
        loading={deleteAsk.busy}
        tone="danger"
        title={t('customers.delete.title')}
        message={t('customers.delete.text', { name: deleteAsk.customer?.name || '' })}
        confirmLabel={t('common.delete')}
      />
    </>
  );
}
