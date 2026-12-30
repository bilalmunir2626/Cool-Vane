// Parts page: your parts list with cost, selling price and stock, plus this month's profit from parts.
// Stock is never typed in directly: it is worked out from stock records, Done jobs and invoices.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Package, Plus, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, DataTable, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney } from '../../lib/money.js';
import { companyMonth, monthOf, monthText } from '../../lib/months.js';
import { formatMonth } from '../../lib/time.js';
import { lineTotal, toHundredths } from '../../lib/jobs.js';
import { fetchCompletedJobs } from '../../lib/jobsApi.js';
import { fetchInvoiceSummaries } from '../../lib/invoicesApi.js';
import { SORTS, TABS, filterParts, partNumbers, partStats, partsMoney, sortParts, tabCounts as countTabs } from '../../lib/parts.js';
import { deleteMove, deletePart, fetchPart, fetchStockOuts, recordStock, setPartActive } from '../../lib/partsApi.js';
import { forgetPart, rememberPart, useParts } from '../../lib/useParts.js';
import { usePaged } from '../../lib/usePaged.js';
import { StockBadge, useQtyLabel } from './PartBits.jsx';
import PartDetails from './PartDetails.jsx';
import PartForm from './PartForm.jsx';
import StockSheet from './StockSheet.jsx';
import '../../styles/leads.css';
import '../../styles/jobs.css';
import '../../styles/parts.css';

const REFRESH_AFTER = 60_000;
const THREE = ' stats--3 stats--money'; // without the profit of the month

function Stat({ label, value, note, tone, active, onClick }) {
  const body = (
    <>
      <span className="stat__label">{label}</span>
      <span className="stat__value num">{value}</span>
      <span className="stat__note">{note}</span>
    </>
  );
  if (!onClick) return <div className={`stat${tone ? ` stat--${tone}` : ''}`}>{body}</div>;
  return (
    <button type="button" className={`stat${tone ? ` stat--${tone}` : ''}${active ? ' is-active' : ''}`} onClick={onClick} aria-pressed={Boolean(active)}>
      {body}
    </button>
  );
}

function StatsSkeleton({ count }) {
  return (
    <div className={`stats${count === 3 ? THREE : ''}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="stat" key={i}>
          <Skeleton width={110} height={12} />
          <Skeleton width={90} height={26} radius={7} />
          <Skeleton width={130} height={12} />
        </div>
      ))}
    </div>
  );
}

export default function PartsPage() {
  const { t, lang } = useI18n();
  const { company, can, isAdmin, timeZone, monthStart } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qtyLabel = useQtyLabel();
  const currency = company.currency;
  // What all parts of the month brought in is private, like Reports. Deleting is for the owner and admins.
  const showProfit = can('reports');

  const catalog = useParts();
  const parts = catalog.ready ? catalog.items : null;

  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [freshId, setFreshId] = useState(null);
  const [form, setForm] = useState({ open: false, part: null });
  const [detail, setDetail] = useState({ open: false, id: null });
  const [stock, setStock] = useState({ open: false, id: null, mode: null });
  const [deleteAsk, setDeleteAsk] = useState({ open: false, part: null, busy: false });
  const [moveAsk, setMoveAsk] = useState({ open: false, part: null, move: null, busy: false });
  const [reloadKey, setReloadKey] = useState(0);
  const [month, setMonth] = useState(null); // money from parts this month, null = loading
  const [retrying, setRetrying] = useState(false);

  const { month: thisMonth, first, last, today } = companyMonth(timeZone, monthStart);
  const monthName = monthText(thisMonth, monthStart, lang);

  // The list may already be loaded (from the job form): show it, and fetch the latest stock quietly.
  const { reload } = catalog;
  const loadedAt = useRef(0);
  useEffect(() => {
    reload().then(() => {
      loadedAt.current = Date.now();
    });
  }, [reload]);

  const loadMonth = useCallback(async () => {
    if (!showProfit) return;
    try {
      const [jobs, invoices, outs] = await Promise.all([
        fetchCompletedJobs(company.id, first, last),
        fetchInvoiceSummaries(company.id),
        fetchStockOuts(company.id, first, last),
      ]);
      setMonth(partsMoney({ jobs, invoices, outs }, { currency, first, last }));
    } catch {
      setMonth({ failed: true });
    }
  }, [showProfit, company.id, first, last, currency]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !loadedAt.current || Date.now() - loadedAt.current < REFRESH_AFTER) return;
      loadedAt.current = Date.now();
      reload();
      loadMonth();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload, loadMonth]);

  // Link from elsewhere: /parts?part=…
  useEffect(() => {
    const id = params.get('part');
    if (!id || !parts) return;
    setParams({}, { replace: true });
    const found = parts.find((p) => p.id === id);
    if (found) {
      if (!found.active) setTab('archived');
      setDetail({ open: true, id });
    }
  }, [params, setParams, parts]);

  const openAdd = useCallback(() => setForm({ open: true, part: null }), []);
  const anyPanelOpen = form.open || detail.open || stock.open || deleteAsk.open || moveAsk.open;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyPanelOpen, openAdd]);

  const stats = useMemo(() => (parts ? partStats(parts, currency) : null), [parts, currency]);
  const counts = useMemo(() => (parts ? countTabs(parts) : {}), [parts]);
  const rows = useMemo(() => (parts ? sortParts(filterParts(parts, { tab, query }), sort, currency, lang) : []), [parts, tab, query, sort, currency, lang]);
  const paged = usePaged(rows, { list: 'parts', resetKey: `${tab}|${query}|${sort}`, revealId: freshId });

  const byId = catalog.byId;
  const detailPart = detail.id ? byId.get(detail.id) || null : null;
  const stockPart = stock.id ? byId.get(stock.id) || null : null;
  const keep = (part) => rememberPart(company.id, part);
  const historyChanged = () => setReloadKey((k) => k + 1);

  function onSaved(saved, isNew) {
    setForm((f) => ({ ...f, open: false }));
    keep(saved);
    historyChanged();
    if (isNew) {
      setFreshId(saved.id);
      setTab('all');
      setQuery('');
      setDetail({ open: true, id: saved.id });
    }
  }

  async function saveStock(part, row) {
    try {
      const { part: fresh } = await recordStock(part.id, row);
      if (fresh) keep(fresh);
      historyChanged();
      setStock((s) => ({ ...s, open: false }));
      if (row.p_kind === 'out') {
        // Stock taken out costs the part's cost at the time (the same sum the database saves).
        const cost = lineTotal(toHundredths(row.p_quantity) ?? 0, partNumbers(part, currency).cost);
        toast.success(t('parts.stock.saved'), t('parts.stock.outCost', { value: formatMoney(cost, currency, lang), month: formatMonth(monthOf(row.p_moved_on, monthStart), lang) }));
        loadMonth();
      } else {
        toast.success(t('parts.stock.saved'));
      }
      return true;
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      // Someone else may have changed the part meanwhile: show the latest numbers.
      fetchPart(part.id)
        .then((p) => p && keep(p))
        .catch(() => {});
      return false;
    }
  }

  async function toggleArchive(part) {
    try {
      const saved = await setPartActive(part.id, !part.active);
      keep(saved);
      toast.success(t(saved.active ? 'parts.restored' : 'parts.archived', { name: saved.name }));
      if (!saved.active) setDetail((d) => ({ ...d, open: false }));
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function confirmDelete() {
    const part = deleteAsk.part;
    setDeleteAsk((s) => ({ ...s, busy: true }));
    try {
      await deletePart(part.id);
      setDetail((d) => ({ ...d, open: false }));
      setDeleteAsk({ open: false, part, busy: false });
      forgetPart(company.id, part.id);
      toast.success(t('parts.deleted'));
    } catch (err) {
      setDeleteAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function confirmDeleteMove() {
    const { part, move } = moveAsk;
    setMoveAsk((s) => ({ ...s, busy: true }));
    try {
      await deleteMove(move.id);
      setMoveAsk({ open: false, part, move, busy: false });
      const fresh = await fetchPart(part.id).catch(() => null);
      if (fresh) keep(fresh);
      historyChanged();
      if (move.kind === 'out') loadMonth();
      toast.success(t('parts.history.deleted'));
    } catch (err) {
      setMoveAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function retry() {
    setRetrying(true);
    await reload();
    setRetrying(false);
  }

  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const money = (v) => formatMoney(v, currency, lang);

  let empty;
  if (parts && parts.length === 0) {
    empty = (
      <EmptyState
        icon={Package}
        title={t('parts.empty.title')}
        text={t('parts.empty.text')}
        action={
          <Button icon={Plus} onClick={openAdd}>
            {t('parts.add')}
          </Button>
        }
      />
    );
  } else if (query) {
    empty = (
      <EmptyState
        compact
        icon={Package}
        title={t('parts.empty.noMatchTitle')}
        text={t('leads.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={() => setQuery('')}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  } else {
    empty = <EmptyState compact icon={Package} title={t(`parts.empty.tab.${tab}`)} />;
  }

  const columns = [
    {
      key: 'part',
      header: t('parts.columns.part'),
      primary: true,
      render: (p) => (
        <span className="part-cell">
          <span className="cell-strong">{p.name}</span>
          {p.code && <bdi className="part-cell__code">{p.code}</bdi>}
        </span>
      ),
    },
    {
      key: 'stock',
      header: t('parts.columns.stock'),
      render: (p) => {
        if (!p.track_stock) return <span className="muted">{t('parts.states.untracked')}</span>;
        const n = partNumbers(p, currency);
        return (
          <span className="part-stock">
            <span className={`num${n.inStock < 0 ? ' num--neg' : ''}`}>{qtyLabel(n.inStock, p.unit)}</span>
            <StockBadge part={p} />
            {n.reserved > 0 && <span className="part-stock__reserved">{t('parts.reservedCell', { qty: qtyLabel(n.reserved, p.unit) })}</span>}
          </span>
        );
      },
    },
    { key: 'cost', header: t('parts.columns.cost'), align: 'end', render: (p) => fmt(partNumbers(p, currency).cost) },
    {
      key: 'sell',
      header: t('parts.columns.sell'),
      align: 'end',
      hideOnPhone: true,
      render: (p) => {
        const sell = partNumbers(p, currency).sell;
        return sell === null ? <span className="muted">—</span> : fmt(sell);
      },
    },
    {
      key: 'value',
      header: t('parts.columns.value'),
      align: 'end',
      hideOnPhone: true,
      render: (p) => (p.track_stock ? fmt(partNumbers(p, currency).value) : <span className="muted">—</span>),
    },
  ];

  const statCount = showProfit ? 4 : 3;
  let profitStat = null;
  if (showProfit) {
    if (!month) profitStat = <Stat label={t('parts.stats.profit')} value={<Skeleton width={90} height={26} radius={7} />} note={monthName} />;
    else if (month.failed) profitStat = <Stat label={t('parts.stats.profit')} value="—" note={t('dashboard.loadFailed')} />;
    else {
      profitStat = (
        <Stat
          label={t('parts.stats.profit')}
          value={fmt(month.profit)}
          tone={month.profit > 0 ? 'green' : month.profit < 0 ? 'red' : undefined}
          note={t(month.outCost ? 'parts.stats.profitNoteOut' : 'parts.stats.profitNote', {
            month: monthName,
            sold: money(month.sold),
            cost: money(month.soldCost),
            out: money(month.outCost),
          })}
        />
      );
    }
  }

  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.parts')} subtitle={t('parts.subtitle')}>
          <Button variant="cta" icon={Plus} onClick={openAdd} title={t('parts.shortcut')} aria-keyshortcuts="n">
            {t('parts.add')}
          </Button>
        </PageHeader>
      </div>
      {createPortal(
        <button type="button" className="fab" onClick={openAdd} aria-label={t('parts.add')}>
          <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
        </button>,
        document.body,
      )}

      {!parts && catalog.error ? (
        <EmptyState
          icon={Package}
          title={t('parts.loadFailed')}
          text={t(errorKey(catalog.error))}
          action={
            <Button variant="secondary" icon={RotateCw} loading={retrying} onClick={retry}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : (
        <>
          {stats ? (
            <div className={`stats fade-in${statCount === 3 ? THREE : ''}`}>
              <Stat label={t('parts.stats.value')} value={fmt(stats.value)} note={t('parts.stats.valueNote', { count: stats.count })} />
              <Stat
                label={t('parts.stats.low')}
                value={stats.low}
                tone={stats.low ? 'amber' : undefined}
                note={stats.low ? t('parts.stats.lowNote') : t('parts.stats.none')}
                active={tab === 'low'}
                onClick={() => setTab(tab === 'low' ? 'all' : 'low')}
              />
              <Stat
                label={t('parts.stats.out')}
                value={stats.out}
                tone={stats.out ? 'red' : undefined}
                note={stats.out ? t('parts.stats.outNote') : t('parts.stats.none')}
                active={tab === 'low'}
                onClick={() => setTab(tab === 'low' ? 'all' : 'low')}
              />
              {profitStat}
            </div>
          ) : (
            <StatsSkeleton count={statCount} />
          )}

          <div className="toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t('parts.searchPlaceholder')} />
            </div>
            <select className="input leads-toolbar__source" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('parts.sort.label')}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`parts.sort.${s}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="tabs" role="tablist" aria-label={t('parts.tabs.label')}>
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`tabs__tab${tab === key ? ' is-active' : ''}${key === 'low' && counts.low ? ' tabs__tab--alert' : ''}`}
                onClick={() => setTab(key)}
              >
                {t(`parts.tabs.${key}`)}
                {parts && <span className="tabs__count num">{counts[key]}</span>}
              </button>
            ))}
          </div>
          <div className="leads-list list-top" key={tab} ref={paged.topRef}>
            <DataTable
              caption={t(`parts.tabs.${tab}`)}
              columns={columns}
              rows={paged.rows}
              loading={!parts}
              onRowClick={(p) => setDetail({ open: true, id: p.id })}
              empty={empty}
              rowClassName={(p) => (p.id === freshId ? 'is-fresh' : undefined)}
            />
            <Pagination paging={paged} />
          </div>
        </>
      )}

      <PartForm
        open={form.open}
        part={form.part}
        parts={parts || []}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={onSaved}
        onNewer={keep}
      />

      <PartDetails
        open={detail.open && Boolean(detailPart)}
        part={detailPart}
        canManage={isAdmin}
        reloadKey={reloadKey}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onEdit={(part) => {
          setDetail((d) => ({ ...d, open: false }));
          setForm({ open: true, part });
        }}
        onStock={(part, mode) => setStock({ open: true, id: part.id, mode })}
        onArchive={toggleArchive}
        onDelete={(part) => setDeleteAsk({ open: true, part, busy: false })}
        onDeleteMove={(part, move) => setMoveAsk({ open: true, part, move, busy: false })}
        onOpenJob={(id) => navigate(`/jobs?job=${id}`)}
        onOpenInvoice={(id) => navigate(`/invoices?invoice=${id}`)}
      />

      <StockSheet
        open={stock.open && Boolean(stockPart)}
        mode={stock.mode}
        part={stockPart}
        today={today}
        onClose={() => setStock((s) => ({ ...s, open: false }))}
        onSave={saveStock}
      />

      <ConfirmDialog
        open={deleteAsk.open}
        onClose={() => setDeleteAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDelete}
        loading={deleteAsk.busy}
        tone="danger"
        title={t('parts.delete.title')}
        message={t('parts.delete.text', { name: deleteAsk.part?.name || '' })}
        confirmLabel={t('common.delete')}
      />

      <ConfirmDialog
        open={moveAsk.open}
        onClose={() => setMoveAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDeleteMove}
        loading={moveAsk.busy}
        tone="danger"
        title={t('parts.history.deleteTitle')}
        message={t('parts.history.deleteText')}
        confirmLabel={t('common.delete')}
      />
    </>
  );
}
