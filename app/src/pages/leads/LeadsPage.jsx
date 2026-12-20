import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, RotateCw, UserPlus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { ChipGroup, SearchField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, DataTable, EmptyState, Modal, Pagination, Segmented, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatPhone } from '../../lib/countries.js';
import { formatMoney } from '../../lib/money.js';
import { monthRange, todayKey } from '../../lib/time.js';
import {
  CLOSED_STAGES,
  LOST_REASONS,
  STAGES,
  applyStageChange,
  filterLeads,
  leadStats,
  leadValue,
  sortLeads,
} from '../../lib/leads.js';
import { deleteLead, fetchLeads, updateLead } from '../../lib/leadsApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { usePaged } from '../../lib/usePaged.js';
import { FollowUp, StageBadge, shortDate } from './LeadBits.jsx';
import LeadBoard from './LeadBoard.jsx';
import LeadDetails from './LeadDetails.jsx';
import LeadForm from './LeadForm.jsx';
import '../../styles/leads.css';

const TABS = ['open', 'due', 'new', 'contacted', 'quote_sent', 'won', 'lost', 'all'];
const VIEW_KEY = 'leads.view';
const REFRESH_AFTER = 60_000; // reload quietly when coming back to the tab after a minute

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

function StatsSkeleton() {
  return (
    <div className="stats" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div className="stat" key={i}>
          <Skeleton width={110} height={12} />
          <Skeleton width={64} height={26} radius={7} />
          <Skeleton width={130} height={12} />
        </div>
      ))}
    </div>
  );
}

export default function LeadsPage() {
  const { t, lang } = useI18n();
  const { company, role, timeZone } = useAuth();
  const toast = useToast();
  const options = useCompanyOptions();
  const currency = company.currency;
  const canSee = role === 'owner' || role === 'admin' || role === 'office';
  const canDelete = role === 'owner' || role === 'admin';

  const [leads, setLeads] = useState(null); // null = still loading
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState('open');
  const [source, setSource] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState(() => (localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list'));
  const [freshId, setFreshId] = useState(null);

  // Panels keep their lead while closing, so they can slide away smoothly.
  const [form, setForm] = useState({ open: false, lead: null });
  const [detail, setDetail] = useState({ open: false, id: null });
  const [lostAsk, setLostAsk] = useState({ open: false, lead: null, reason: '' });
  const [deleteAsk, setDeleteAsk] = useState({ open: false, lead: null, busy: false });

  const loadedAt = useRef(0);
  const { reload: reloadOptions, ensure: ensureOptions } = options;
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) {
        setLeads(null);
        setLoadError(null);
      }
      try {
        // Sources and services someone else added are picked up too.
        const [rows] = await Promise.all([fetchLeads(company.id), quiet ? reloadOptions() : ensureOptions()]);
        loadedAt.current = Date.now();
        setLeads(rows);
        setLoadError(null);
      } catch (err) {
        if (!quiet) setLoadError(errorKey(err));
      }
    },
    [company.id, reloadOptions, ensureOptions],
  );

  useEffect(() => {
    if (canSee) load();
  }, [canSee, load]);

  // Someone else in the company may have added leads: refresh when the person comes back.
  useEffect(() => {
    if (!canSee) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > REFRESH_AFTER) load({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [canSee, load]);

  useEffect(() => {
    localStorage.setItem(VIEW_KEY, view);
  }, [view]);

  const anyPanelOpen = form.open || detail.open || lostAsk.open || deleteAsk.open;
  const openAdd = useCallback(() => setForm({ open: true, lead: null }), []);

  // Keyboard shortcut: N adds a lead (when not typing somewhere).
  useEffect(() => {
    if (!canSee) return undefined;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSee, anyPanelOpen, openAdd]);

  const today = todayKey(timeZone);
  const stats = useMemo(() => (leads ? leadStats(leads, { currency, timeZone }) : null), [leads, currency, timeZone]);

  const tabCounts = useMemo(() => {
    if (!stats) return {};
    return { ...stats.count, open: stats.open, due: stats.due, all: leads.length };
  }, [stats, leads]);

  const listRows = useMemo(
    () => (leads ? sortLeads(filterLeads(leads, { tab, source, query, today }), tab) : []),
    [leads, tab, source, query, today],
  );
  // Search, tabs and the source filter work on every lead; then one page is shown.
  const paged = usePaged(listRows, { list: 'leads', resetKey: `${tab}|${source}|${query}`, revealId: freshId });

  // The board shows open leads plus those won or lost this month (older ones stay in the list).
  const boardRows = useMemo(() => {
    if (!leads) return [];
    const { start } = monthRange(today.slice(0, 7), timeZone);
    const recent = (l) => !CLOSED_STAGES.includes(l.stage) || (l.closed_at && new Date(l.closed_at) >= start);
    return sortLeads(filterLeads(leads, { tab: 'all', source, query, today }).filter(recent), 'all');
  }, [leads, source, query, today, timeZone]);

  const replace = (row) => setLeads((list) => list.map((l) => (l.id === row.id ? row : l)));
  const detailLead = leads?.find((l) => l.id === detail.id) || null;

  async function saveChanges(lead, changes, successMessage, optimistic) {
    replace(optimistic);
    try {
      replace(await updateLead(lead.id, changes));
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (err) {
      replace(lead);
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      return false;
    }
  }

  function moveStage(lead, stage) {
    if (lead.stage === stage) return;
    if (stage === 'lost') {
      setLostAsk({ open: true, lead, reason: '' });
      return;
    }
    saveChanges(lead, { stage, lost_reason: null }, t('leads.moved', { stage: t(`stages.${stage}`) }), applyStageChange(lead, stage));
  }

  function confirmLost() {
    const { lead, reason } = lostAsk;
    if (!lead || !reason) return;
    setLostAsk((s) => ({ ...s, open: false }));
    saveChanges(lead, { stage: 'lost', lost_reason: reason }, t('leads.moved', { stage: t('stages.lost') }), applyStageChange(lead, 'lost', reason));
  }

  function setFollowUp(lead, date) {
    const value = date || null;
    if ((lead.follow_up_on || null) === value) return;
    const message = value ? t('leads.details.followUpSet', { date: shortDate(value, lang, today) }) : t('leads.details.followUpCleared');
    saveChanges(lead, { follow_up_on: value }, message, { ...lead, follow_up_on: value });
  }

  function onSaved(row, isNew) {
    setForm((f) => ({ ...f, open: false }));
    if (isNew) {
      setLeads((list) => [row, ...list]);
      setFreshId(row.id);
      // Make sure the new lead is visible in the list.
      if (!filterLeads([row], { tab, source, query: '', today }).length) setTab('open');
      setSource((s) => (s && s !== row.source ? '' : s));
      setQuery('');
    } else {
      replace(row);
    }
  }

  async function confirmDelete() {
    const lead = deleteAsk.lead;
    setDeleteAsk((s) => ({ ...s, busy: true }));
    try {
      await deleteLead(lead.id);
      setLeads((list) => list.filter((l) => l.id !== lead.id));
      setDeleteAsk({ open: false, lead, busy: false });
      setDetail((d) => ({ ...d, open: false }));
      toast.success(t('leads.deleted'));
    } catch (err) {
      setDeleteAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  const openLead = (lead) => setDetail({ open: true, id: lead.id });

  if (!canSee) {
    return (
      <>
        <PageHeader title={t('nav.leads')} />
        <EmptyState icon={UserPlus} title={t('leads.noAccess.title')} text={t('leads.noAccess.text')} />
      </>
    );
  }

  // Source filter: every source, hidden ones too (old leads may still use them).
  const sourceFilterChoices = [
    ...options.choices('lead_source'),
    ...options.items.filter((o) => o.kind === 'lead_source' && o.hidden).map((o) => ({ value: o.id, label: o.label })),
  ];

  const filtersOn = Boolean(query || source);
  const clearFilters = () => {
    setQuery('');
    setSource('');
  };

  let empty;
  if (leads && leads.length === 0) {
    empty = (
      <EmptyState
        icon={UserPlus}
        title={t('leads.empty.title')}
        text={t('leads.empty.text')}
        action={
          <Button icon={Plus} onClick={openAdd}>
            {t('leads.add')}
          </Button>
        }
      />
    );
  } else if (filtersOn) {
    empty = (
      <EmptyState
        compact
        icon={UserPlus}
        title={t('leads.empty.noMatchTitle')}
        text={t('leads.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={clearFilters}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  } else if (tab === 'due') {
    empty = <EmptyState compact icon={UserPlus} title={t('leads.empty.dueTitle')} text={t('leads.empty.dueText')} />;
  } else {
    empty = <EmptyState compact icon={UserPlus} title={t('leads.empty.column')} />;
  }

  const columns = [
    {
      key: 'name',
      header: t('leads.columns.name'),
      primary: true,
      render: (l) => (
        <span className="lead-name">
          <span className="cell-strong">{l.name}</span>
          {l.phone && (
            <bdi dir="ltr" className="lead-name__phone">
              {formatPhone(l.phone)}
            </bdi>
          )}
        </span>
      ),
    },
    { key: 'stage', header: t('leads.columns.stage'), render: (l) => <StageBadge stage={l.stage} /> },
    { key: 'source', header: t('leads.columns.source'), hideOnPhone: true, render: (l) => options.label('lead_source', l.source) },
    { key: 'service', header: t('leads.columns.service'), hideOnPhone: true, render: (l) => (l.service ? options.label('service', l.service) : <span className="muted">—</span>) },
    { key: 'followUp', header: t('leads.columns.followUp'), render: (l) => <FollowUp lead={l} today={today} /> },
    {
      key: 'value',
      header: t('leads.columns.value'),
      align: 'end',
      hideOnPhone: true,
      render: (l) =>
        l.estimated_value === null || l.estimated_value === undefined ? (
          <span className="muted">—</span>
        ) : (
          <bdi>{formatMoney(leadValue(l, currency), currency, lang)}</bdi>
        ),
    },
  ];

  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.leads')} subtitle={t('leads.subtitle')}>
          <Button variant="cta" icon={Plus} onClick={openAdd} title={t('leads.shortcut')} aria-keyshortcuts="n">
            {t('leads.add')}
          </Button>
        </PageHeader>
      </div>
      {/* Phones: a round "+" button above the tab bar, always within thumb reach.
          It lives outside the page so the page's slide-in animation cannot move it. */}
      {createPortal(
        <button type="button" className="fab" onClick={openAdd} aria-label={t('leads.add')}>
          <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
        </button>,
        document.body,
      )}

      {loadError ? (
        <EmptyState
          icon={UserPlus}
          title={t('leads.loadFailed')}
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
                label={t('leads.stats.open')}
                value={stats.open}
                note={t('leads.stats.openNote', { value: formatMoney(stats.openValue, currency, lang) })}
                active={view === 'list' && tab === 'open'}
                onClick={() => {
                  setView('list');
                  setTab('open');
                }}
              />
              <Stat
                label={t('leads.stats.due')}
                value={stats.due}
                tone={stats.overdue ? 'red' : stats.due ? 'amber' : undefined}
                note={stats.overdue ? t('leads.stats.dueNote', { count: stats.overdue }) : t('leads.stats.dueNoneLate')}
                active={view === 'list' && tab === 'due'}
                onClick={() => {
                  setView('list');
                  setTab('due');
                }}
              />
              <Stat
                label={t('leads.stats.won')}
                value={stats.wonThisMonth}
                tone={stats.wonThisMonth ? 'green' : undefined}
                note={t('leads.stats.wonNote', { value: formatMoney(stats.wonValueThisMonth, currency, lang) })}
                active={view === 'list' && tab === 'won'}
                onClick={() => {
                  setView('list');
                  setTab('won');
                }}
              />
              <Stat
                label={t('leads.stats.winRate')}
                value={stats.winRate === null ? '—' : `${stats.winRate}%`}
                note={stats.winRate === null ? t('leads.stats.winRateEmpty') : t('leads.stats.winRateNote')}
              />
            </div>
          ) : (
            <StatsSkeleton />
          )}

          <div className="toolbar leads-toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t('leads.searchPlaceholder')} />
            </div>
            <select className="input leads-toolbar__source" value={source} onChange={(e) => setSource(e.target.value)} aria-label={t('leads.sourceFilter')}>
              <option value="">{t('leads.allSources')}</option>
              {sourceFilterChoices.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="toolbar__actions">
              <Segmented
                label={t('leads.view.label')}
                value={view}
                onChange={setView}
                size="sm"
                options={[
                  { value: 'list', label: t('leads.view.list') },
                  { value: 'board', label: t('leads.view.board') },
                ]}
              />
            </div>
          </div>

          {view === 'list' ? (
            <>
              <div className="tabs" role="tablist" aria-label={t('leads.tabs.label')}>
                {TABS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    className={`tabs__tab${tab === key ? ' is-active' : ''}${key === 'due' && stats?.overdue ? ' tabs__tab--alert' : ''}`}
                    onClick={() => setTab(key)}
                  >
                    {STAGES.includes(key) ? t(`stages.${key}`) : t(`leads.tabs.${key}`)}
                    {stats && <span className="tabs__count num">{tabCounts[key]}</span>}
                  </button>
                ))}
              </div>
              <div className="leads-list list-top" key={`${tab}`} ref={paged.topRef}>
                <DataTable
                  caption={t('nav.leads')}
                  columns={columns}
                  rows={paged.rows}
                  loading={!leads}
                  onRowClick={openLead}
                  empty={empty}
                  rowClassName={(l) => (l.id === freshId ? 'is-fresh' : undefined)}
                />
                <Pagination paging={paged} />
              </div>
            </>
          ) : !leads ? (
            <div className="board" aria-hidden="true">
              {STAGES.map((s) => (
                <div className="board__col" key={s}>
                  <Skeleton width={90} height={14} />
                  <div className="board__list">
                    {[0, 1].map((i) => (
                      <div className="lead-card lead-card--skeleton" key={i}>
                        <Skeleton width="70%" height={14} />
                        <Skeleton width="45%" height={12} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : leads.length === 0 ? (
            empty
          ) : (
            <>
              <LeadBoard leads={boardRows} today={today} onOpen={openLead} onMove={moveStage} />
              <p className="board__note">
                <span className="board__drag-hint">{t('leads.board.dropHint')} </span>
                {t('leads.board.note')}
              </p>
            </>
          )}
        </>
      )}

      <LeadForm
        open={form.open}
        lead={form.lead}
        leads={leads || []}
        today={today}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={onSaved}
        onOpenLead={(id) => {
          setForm((f) => ({ ...f, open: false }));
          setDetail({ open: true, id });
        }}
      />

      <LeadDetails
        open={detail.open && Boolean(detailLead)}
        lead={detailLead}
        today={today}
        canDelete={canDelete}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onStage={moveStage}
        onFollowUp={setFollowUp}
        onEdit={(lead) => {
          setDetail((d) => ({ ...d, open: false }));
          setForm({ open: true, lead });
        }}
        onDelete={(lead) => setDeleteAsk({ open: true, lead, busy: false })}
      />

      <Modal
        open={lostAsk.open}
        onClose={() => setLostAsk((s) => ({ ...s, open: false }))}
        size="sm"
        title={t('leads.lost.title')}
        description={lostAsk.lead?.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setLostAsk((s) => ({ ...s, open: false }))}>
              {t('common.cancel')}
            </Button>
            <Button onClick={confirmLost} disabled={!lostAsk.reason}>
              {t('leads.lost.confirm')}
            </Button>
          </>
        }
      >
        <ChipGroup
          label={t('leads.details.lostReason')}
          hint={t('leads.lost.hint')}
          options={LOST_REASONS.map((r) => ({ value: r, label: t(`lostReasons.${r}`) }))}
          value={lostAsk.reason}
          onChange={(reason) => setLostAsk((s) => ({ ...s, reason }))}
        />
      </Modal>

      <ConfirmDialog
        open={deleteAsk.open}
        onClose={() => setDeleteAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDelete}
        loading={deleteAsk.busy}
        tone="danger"
        title={t('leads.delete.title')}
        message={t('leads.delete.text', { name: deleteAsk.lead?.name || '' })}
        confirmLabel={t('common.delete')}
      />
    </>
  );
}
