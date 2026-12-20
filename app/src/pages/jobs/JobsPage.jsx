import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RotateCw, Wrench } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, DataTable, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney } from '../../lib/money.js';
import { todayKey } from '../../lib/time.js';
import { filterJobs, jobMoney, jobNumber, jobStats, sortJobs, withStatus } from '../../lib/jobs.js';
import { deleteJob, fetchCustomers, fetchJob, fetchJobParts, fetchJobs, fetchLead, updateJob } from '../../lib/jobsApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { usePaged } from '../../lib/usePaged.js';
import { useStaff } from '../../lib/useStaff.js';
import { applyChanges } from '../../lib/dispatch.js';
import { moveJob } from '../../lib/dispatchApi.js';
import ScheduleSheet from '../dispatch/ScheduleSheet.jsx';
import { TechAvatar } from '../dispatch/DispatchBits.jsx';
import { JobDay, StatusBadge } from './JobBits.jsx';
import JobDetails from './JobDetails.jsx';
import JobForm from './JobForm.jsx';
import '../../styles/leads.css';
import '../../styles/jobs.css';

const TABS = ['active', 'today', 'completed', 'cancelled', 'all'];
const REFRESH_AFTER = 60_000;

function Stat({ label, value, note, tone, active, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`stat${tone ? ` stat--${tone}` : ''}${active ? ' is-active' : ''}`}
      onClick={onClick}
      aria-pressed={onClick ? Boolean(active) : undefined}
    >
      <span className="stat__label">{label}</span>
      <span className="stat__value num">{value}</span>
      <span className="stat__note">{note}</span>
    </Tag>
  );
}

function StatsSkeleton({ count }) {
  return (
    <div className={`stats stats--${count}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="stat" key={i}>
          <Skeleton width={110} height={12} />
          <Skeleton width={64} height={26} radius={7} />
          <Skeleton width={130} height={12} />
        </div>
      ))}
    </div>
  );
}

export default function JobsPage() {
  const { t, lang } = useI18n();
  const { company, role, timeZone } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const options = useCompanyOptions();
  const staff = useStaff();
  const currency = company.currency;
  const canEdit = role === 'owner' || role === 'admin' || role === 'office';
  const canDelete = role === 'owner' || role === 'admin';
  const showMoney = canEdit;

  const [jobs, setJobs] = useState(null); // null = still loading
  const [customers, setCustomers] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState('active');
  const [query, setQuery] = useState('');
  const [freshId, setFreshId] = useState(null);

  const [form, setForm] = useState({ open: false, job: null, parts: null, preset: null });
  const [detail, setDetail] = useState({ open: false, id: null });
  const [deleteAsk, setDeleteAsk] = useState({ open: false, job: null, busy: false });
  const [schedule, setSchedule] = useState({ open: false, id: null });

  const loadedAt = useRef(0);
  const { reload: reloadOptions, ensure: ensureOptions } = options;
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) {
        setJobs(null);
        setLoadError(null);
      }
      try {
        const [rows, people] = await Promise.all([
          fetchJobs(company.id),
          fetchCustomers(company.id),
          quiet ? reloadOptions() : ensureOptions(),
        ]);
        loadedAt.current = Date.now();
        setJobs(rows);
        setCustomers(people);
        setLoadError(null);
        return rows;
      } catch (err) {
        if (!quiet) setLoadError(errorKey(err));
        return null;
      }
    },
    [company.id, reloadOptions, ensureOptions],
  );

  const [ready, setReady] = useState(false);
  useEffect(() => {
    load().then(() => setReady(true));
  }, [load]);

  // Someone else may have changed jobs: refresh quietly when the person comes back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > REFRESH_AFTER) load({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const openAdd = useCallback((preset = null) => setForm({ open: true, job: null, parts: null, preset }), []);

  // Links from other pages: /jobs?new=1&lead=…, /jobs?new=1&customer=…, /jobs?job=…
  useEffect(() => {
    if (!ready || !jobs) return;
    const leadId = params.get('lead');
    const customerId = params.get('customer');
    const jobId = params.get('job');
    const wantsNew = params.get('new') === '1';
    if (!wantsNew && !jobId) return;
    setParams({}, { replace: true });
    if (jobId) {
      if (jobs.some((j) => j.id === jobId)) setDetail({ open: true, id: jobId });
      return;
    }
    if (!canEdit) return;
    if (leadId) {
      fetchLead(leadId)
        .then((lead) => (lead ? openAdd({ lead }) : openAdd()))
        .catch((err) => toast.error(t('jobs.leadLoadFailed'), t(errorKey(err))));
      return;
    }
    openAdd(customerId ? { customerId } : null);
  }, [ready, jobs, params, setParams, canEdit, openAdd, toast, t]);

  const anyPanelOpen = form.open || detail.open || deleteAsk.open || schedule.open;
  // Keyboard shortcut: N adds a job (when not typing somewhere).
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
  const stats = useMemo(() => (jobs ? jobStats(jobs, { currency, timeZone }) : null), [jobs, currency, timeZone]);
  const tabCounts = useMemo(() => {
    if (!stats) return {};
    return { active: stats.active, today: stats.today, completed: stats.count.completed, cancelled: stats.count.cancelled, all: jobs.length };
  }, [stats, jobs]);
  const rows = useMemo(() => (jobs ? sortJobs(filterJobs(jobs, { tab, query, today }), tab) : []), [jobs, tab, query, today]);
  // Search and tabs work on every job; then one page is shown.
  const paged = usePaged(rows, { list: 'jobs', resetKey: `${tab}|${query}`, revealId: freshId });

  const replace = (row) => setJobs((list) => list.map((j) => (j.id === row.id ? row : j)));
  const detailJob = jobs?.find((j) => j.id === detail.id) || null;
  const scheduleJob = jobs?.find((j) => j.id === schedule.id) || null;

  // "Reschedule" from the job panel: day, technician, time and length.
  async function reschedule(job, changes) {
    replace(applyChanges(job, changes));
    try {
      const saved = await moveJob(job, changes);
      replace(saved);
      toast.success(t('dispatch.moved', { number: jobNumber(saved.number) }));
      return true;
    } catch (err) {
      if (err?.code === 'job_changed' && err.fresh) {
        replace(err.fresh);
        toast.error(t('dispatch.changedByOther', { number: jobNumber(job.number) }), t('dispatch.changedByOtherText'));
      } else {
        replace(job);
        toast.error(t('toast.saveFailed'), t(errorKey(err)));
      }
      return false;
    }
  }

  async function changeStatus(job, status) {
    if (job.status === status) return;
    // Show the change at once; the database sets the real "done on" day.
    replace(withStatus(job, status, today));
    try {
      replace(await updateJob(job.id, { status, done_on: null }));
      toast.success(t('jobs.statusChanged', { number: jobNumber(job.number), status: t(`jobStatuses.${status}`) }));
    } catch (err) {
      replace(job);
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function openEdit(job) {
    setDetail((d) => ({ ...d, open: false }));
    try {
      const parts = await fetchJobParts(job.id);
      setForm({ open: true, job, parts, preset: null });
    } catch (err) {
      toast.error(t('jobs.loadFailed'), t(errorKey(err)));
    }
  }

  function onSaved(row, isNew) {
    setForm((f) => ({ ...f, open: false }));
    // A customer added with the job joins the list straight away.
    if (row.customer && !customers.some((c) => c.id === row.customer.id)) setCustomers((list) => [...list, row.customer]);
    if (isNew) {
      setJobs((list) => [row, ...list]);
      setFreshId(row.id);
      if (!filterJobs([row], { tab, query: '', today }).length) setTab(row.status === 'completed' ? 'completed' : 'all');
      setQuery('');
    } else {
      replace(row);
    }
  }

  async function confirmDelete() {
    const job = deleteAsk.job;
    setDeleteAsk((s) => ({ ...s, busy: true }));
    try {
      await deleteJob(job.id);
      setJobs((list) => list.filter((j) => j.id !== job.id));
      setDeleteAsk({ open: false, job, busy: false });
      setDetail((d) => ({ ...d, open: false }));
      toast.success(t('jobs.deleted'));
    } catch (err) {
      setDeleteAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  // The job may have changed on another screen: read it again when its panel opens.
  const openJob = (job) => {
    setDetail({ open: true, id: job.id });
    fetchJob(job.id).then(replace).catch(() => {});
  };

  let empty;
  if (jobs && jobs.length === 0) {
    empty = (
      <EmptyState
        icon={Wrench}
        title={t('jobs.empty.title')}
        text={t(canEdit ? 'jobs.empty.text' : 'jobs.empty.textReadOnly')}
        action={
          canEdit && (
            <Button icon={Plus} onClick={() => openAdd()}>
              {t('jobs.add')}
            </Button>
          )
        }
      />
    );
  } else if (query) {
    empty = (
      <EmptyState
        compact
        icon={Wrench}
        title={t('jobs.empty.noMatchTitle')}
        text={t('jobs.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={() => setQuery('')}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  } else {
    empty = <EmptyState compact icon={Wrench} title={t(`jobs.empty.tab.${tab}`)} />;
  }

  const money = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const columns = [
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
    { key: 'day', header: t('jobs.columns.day'), render: (j) => <JobDay job={j} today={today} /> },
    { key: 'service', header: t('jobs.columns.service'), hideOnPhone: true, render: (j) => (j.service ? options.label('service', j.service) : <span className="muted">—</span>) },
    {
      key: 'technician',
      header: t('dispatch.technician'),
      hideOnPhone: true,
      render: (j) => {
        const s = j.technician_id ? staff.byId.get(j.technician_id) : null;
        if (!s) return <span className="muted">—</span>;
        return (
          <span className="tech-cell">
            <TechAvatar staff={s} size={22} />
            <span>{s.name}</span>
          </span>
        );
      },
    },
    { key: 'status', header: t('jobs.columns.status'), render: (j) => <StatusBadge status={j.status} /> },
  ];
  if (showMoney) {
    columns.push(
      { key: 'charge', header: t('jobs.columns.charge'), align: 'end', render: (j) => money(jobMoney(j, currency).charge) },
      {
        key: 'profit',
        header: t('jobs.columns.profit'),
        align: 'end',
        hideOnPhone: true,
        render: (j) => {
          const m = jobMoney(j, currency);
          return <span className={m.profit < 0 ? 'num--neg' : undefined}>{money(m.profit)}</span>;
        },
      },
    );
  }

  const statCount = showMoney ? 4 : 3;
  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.jobs')} subtitle={t('jobs.subtitle')}>
          {canEdit && (
            <Button variant="cta" icon={Plus} onClick={() => openAdd()} title={t('jobs.shortcut')} aria-keyshortcuts="n">
              {t('jobs.add')}
            </Button>
          )}
        </PageHeader>
      </div>
      {canEdit &&
        createPortal(
          <button type="button" className="fab" onClick={() => openAdd()} aria-label={t('jobs.add')}>
            <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>,
          document.body,
        )}

      {loadError ? (
        <EmptyState
          icon={Wrench}
          title={t('jobs.loadFailed')}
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
            <div className={`stats stats--${statCount} fade-in`}>
              <Stat
                label={t('jobs.stats.active')}
                value={stats.active}
                note={t('jobs.stats.activeNote', { count: stats.count.in_progress })}
                active={tab === 'active'}
                onClick={() => setTab('active')}
              />
              <Stat
                label={t('jobs.stats.today')}
                value={stats.today}
                tone={stats.late ? 'red' : stats.today ? 'amber' : undefined}
                note={stats.late ? t('jobs.stats.lateNote', { count: stats.late }) : t('jobs.stats.noneLate')}
                active={tab === 'today'}
                onClick={() => setTab('today')}
              />
              <Stat
                label={t('jobs.stats.done')}
                value={stats.completedThisMonth}
                tone={stats.completedThisMonth ? 'green' : undefined}
                note={showMoney ? t('jobs.stats.doneNote', { value: formatMoney(stats.revenue, currency, lang) }) : t('jobs.stats.doneNoteCount')}
                active={tab === 'completed'}
                onClick={() => setTab('completed')}
              />
              {showMoney && (
                <Stat
                  label={t('jobs.stats.profit')}
                  value={<bdi>{formatMoney(stats.profit, currency, lang)}</bdi>}
                  tone={stats.profit < 0 ? 'red' : undefined}
                  note={t('jobs.stats.profitNote', { value: formatMoney(stats.parts, currency, lang) })}
                />
              )}
            </div>
          ) : (
            <StatsSkeleton count={statCount} />
          )}

          <div className="toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t('jobs.searchPlaceholder')} />
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label={t('jobs.tabs.label')}>
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`tabs__tab${tab === key ? ' is-active' : ''}${key === 'today' && stats?.late ? ' tabs__tab--alert' : ''}`}
                onClick={() => setTab(key)}
              >
                {t(`jobs.tabs.${key}`)}
                {stats && <span className="tabs__count num">{tabCounts[key]}</span>}
              </button>
            ))}
          </div>
          <div className="leads-list list-top" key={tab} ref={paged.topRef}>
            <DataTable
              caption={t('nav.jobs')}
              columns={columns}
              rows={paged.rows}
              loading={!jobs}
              onRowClick={openJob}
              empty={empty}
              rowClassName={(j) => (j.id === freshId ? 'is-fresh' : undefined)}
            />
            <Pagination paging={paged} />
          </div>
        </>
      )}

      {canEdit && (
        <JobForm
          open={form.open}
          job={form.job}
          parts={form.parts}
          preset={form.preset}
          customers={customers}
          otherJobs={jobs || []}
          today={today}
          onClose={() => setForm((f) => ({ ...f, open: false }))}
          onSaved={onSaved}
        />
      )}

      {canEdit && (
        <ScheduleSheet
          open={schedule.open && Boolean(scheduleJob)}
          job={scheduleJob}
          jobs={jobs || []}
          today={today}
          onClose={() => setSchedule((s) => ({ ...s, open: false }))}
          onSave={reschedule}
        />
      )}

      <JobDetails
        open={detail.open && Boolean(detailJob)}
        job={detailJob}
        today={today}
        canEdit={canEdit}
        canDelete={canDelete}
        showMoney={showMoney}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onStatus={changeStatus}
        onEdit={openEdit}
        onDelete={(job) => setDeleteAsk({ open: true, job, busy: false })}
        onOpenCustomer={(id) => navigate(`/customers?customer=${id}`)}
        onReschedule={(job) => {
          setDetail((d) => ({ ...d, open: false }));
          setSchedule({ open: true, id: job.id });
        }}
      />

      <ConfirmDialog
        open={deleteAsk.open}
        onClose={() => setDeleteAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDelete}
        loading={deleteAsk.busy}
        tone="danger"
        title={t('jobs.delete.title', { number: deleteAsk.job ? jobNumber(deleteAsk.job.number) : '' })}
        message={t('jobs.delete.text')}
        confirmLabel={t('common.delete')}
      />
    </>
  );
}
