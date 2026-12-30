// One part: stock, cost and price, quick stock actions, and its full history
// (stock bought, taken out, count fixes, jobs that used it, invoices that sold it).
import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, ChevronRight, ClipboardCheck, PackageMinus, PackagePlus, Pencil, Trash2, TriangleAlert, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { AddedBy } from '../../components/RecordNotes.jsx';
import { Button, Drawer, Skeleton } from '../../components/ui/index.js';
import { formatMoney, toMinor } from '../../lib/money.js';
import { formatDateKey } from '../../lib/time.js';
import { jobNumber } from '../../lib/jobs.js';
import { invoiceNumber } from '../../lib/invoices.js';
import { partHistory, partNumbers } from '../../lib/parts.js';
import { fetchPartMoves, fetchPartSales, fetchPartUses } from '../../lib/partsApi.js';
import { useTeamNames } from '../../lib/useTeamNames.js';
import { StockBadge, useQtyLabel } from './PartBits.jsx';

function HistorySkeleton() {
  return (
    <ul className="part-history" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="part-history__item">
          <span className="part-history__main">
            <Skeleton width="50%" height={13} />
            <Skeleton width="35%" height={11} />
          </span>
          <Skeleton width={56} height={14} />
        </li>
      ))}
    </ul>
  );
}

/**
 * canManage: owner or admin (delete the part, delete records).
 * reloadKey: changes after stock is saved, to load the history again.
 */
export default function PartDetails({ open, part, canManage, reloadKey, onClose, onEdit, onStock, onArchive, onDelete, onDeleteMove, onOpenJob, onOpenInvoice }) {
  const { t, lang } = useI18n();
  const { company, can } = useAuth();
  const qtyLabel = useQtyLabel();
  const [history, setHistory] = useState({ partId: null, rows: null, failed: false });
  const nameOf = useTeamNames((history.rows || []).map((e) => e.row.created_by));

  const partId = part?.id;
  useEffect(() => {
    if (!open || !partId) return undefined;
    let alive = true;
    setHistory((h) => (h.partId === partId ? h : { partId, rows: null, failed: false }));
    Promise.all([fetchPartMoves(partId), fetchPartUses(partId), fetchPartSales(partId)])
      .then(([moves, uses, sales]) => alive && setHistory({ partId, rows: partHistory(moves, uses, sales), failed: false }))
      .catch(() => alive && setHistory({ partId, rows: [], failed: true }));
    return () => {
      alive = false;
    };
  }, [open, partId, reloadKey]);

  if (!part) return null;

  const currency = company.currency;
  const n = partNumbers(part, currency);
  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const qty = (h) => qtyLabel(h, part.unit);
  const rows = history.partId === part.id ? history.rows : null;
  const usedAnywhere = (part.job_lines || 0) + (part.sale_lines || 0) > 0;
  const day = (d) => (d ? formatDateKey(d, lang, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  function entryText(e) {
    const r = e.row;
    if (e.type === 'move') {
      const parts = [t(`parts.history.${e.kind}`)];
      return parts;
    }
    if (e.type === 'sale') return [t('parts.history.sold', { number: invoiceNumber(r.invoice?.number || 0) })];
    const number = jobNumber(r.job?.number || 0);
    if (e.effect === 'stock') return [t('parts.history.jobDone', { number })];
    if (e.effect === 'reserved') return [t('parts.history.jobOpen', { number })];
    return [t('parts.history.jobCancelled', { number })];
  }

  function entryMeta(e) {
    const r = e.row;
    const bits = [day(e.day)];
    if (e.type === 'move') {
      if (e.kind === 'in' && r.unit_cost !== null) bits.push(t('parts.history.paid', { value: formatMoney(toMinor(r.cost ?? 0, currency) ?? 0, currency, lang) }));
      if (e.kind === 'out') bits.push(t('parts.history.outCost', { value: formatMoney(toMinor(r.cost ?? 0, currency) ?? 0, currency, lang) }));
      if (r.supplier) bits.push(r.supplier);
      if (r.note) bits.push(r.note);
      bits.push(nameOf(r.created_by));
    } else if (e.type === 'sale') {
      if (r.invoice?.bill_name) bits.push(r.invoice.bill_name);
      if (r.invoice?.status === 'void') bits.push(t('parts.history.voided'));
    } else if (r.job?.customer?.name) {
      bits.push(r.job.customer.name);
    }
    return bits.filter(Boolean).join(' · ');
  }

  const sign = (h) => (h > 0 ? `+${qty(h)}` : qty(h));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={part.name}
      description={[part.code, t(`parts.units.${part.unit}`)].filter(Boolean).join(' · ')}
      footer={
        <>
          {canManage && !usedAnywhere && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Trash2} onClick={() => onDelete(part)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="ghost" icon={part.active ? Archive : ArchiveRestore} onClick={() => onArchive(part)}>
            {t(part.active ? 'parts.actions.archive' : 'parts.actions.restore')}
          </Button>
          <Button variant="secondary" icon={Pencil} onClick={() => onEdit(part)}>
            {t('common.edit')}
          </Button>
        </>
      }
    >
      <div className="lead-detail">
        {!part.active && <p className="lead-detail__note">{t('parts.details.archivedNote')}</p>}

        <div className="mini-stats">
          <div className="mini-stat">
            <span className="mini-stat__label">{t('parts.details.inStock')}</span>
            <span className={`mini-stat__value num${part.track_stock && n.inStock <= 0 ? ' num--neg' : ''}`}>
              {part.track_stock ? qty(n.inStock) : '—'}
            </span>
            <StockBadge part={part} />
          </div>
          <div className="mini-stat">
            <span className="mini-stat__label">{t('parts.details.cost')}</span>
            <span className="mini-stat__value num">{fmt(n.cost)}</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat__label">{t('parts.details.sell')}</span>
            <span className="mini-stat__value num">{n.sell === null ? '—' : fmt(n.sell)}</span>
            {n.markup !== null && <span className="mini-stat__note">{t('parts.details.markup', { value: n.markup })}</span>}
          </div>
        </div>

        {part.track_stock ? (
          <dl className="ledger ledger--plain">
            <div className="ledger__row">
              <dt>
                {t('parts.details.reserved')}
                <span className="ledger__hint">{t('parts.details.reservedNote')}</span>
              </dt>
              <dd className="num">{qty(n.reserved)}</dd>
            </div>
            <div className="ledger__row">
              <dt>{t('parts.details.value')}</dt>
              <dd className="num">{fmt(n.value)}</dd>
            </div>
          </dl>
        ) : (
          <p className="lead-detail__note">{t('parts.details.notCounted')}</p>
        )}
        {part.track_stock && n.reserved > 0 && n.available < 0 && (
          <p className="lead-detail__note lead-detail__note--warn part-short">
            <TriangleAlert size={15} aria-hidden="true" />
            {t('parts.details.short', { qty: qty(-n.available) })}
          </p>
        )}

        {part.track_stock && part.active && (
          <div className="part-actions">
            <Button size="sm" variant="cta" icon={PackagePlus} onClick={() => onStock(part, 'in')}>
              {t('parts.actions.addStock')}
            </Button>
            <Button size="sm" variant="secondary" icon={PackageMinus} onClick={() => onStock(part, 'out')}>
              {t('parts.actions.takeOut')}
            </Button>
            <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={() => onStock(part, 'count')}>
              {t('parts.actions.count')}
            </Button>
          </div>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('parts.details.history')}</h3>
          {rows === null ? (
            <HistorySkeleton />
          ) : rows.length === 0 ? (
            <p className="history-empty">{history.failed ? t('parts.details.historyFailed') : t('parts.details.noHistory')}</p>
          ) : (
            <ul className="part-history fade-in">
              {rows.map((e) => {
                let link = null;
                if (e.type === 'job' && can('jobs')) link = () => onOpenJob(e.row.job.id);
                if (e.type === 'sale' && can('invoices')) link = () => onOpenInvoice(e.row.invoice.id);
                const muted = e.effect === 'none' || e.effect === 'reserved';
                const body = (
                  <>
                    <span className="part-history__main">
                      <span className="part-history__title">{entryText(e)}</span>
                      <span className="part-history__meta">{entryMeta(e)}</span>
                    </span>
                    <span className={`part-history__qty num${muted ? ' muted' : e.qty < 0 ? ' is-out' : ' is-in'}`}>
                      {e.effect === 'reserved' ? qty(e.qty) : e.effect === 'none' ? '—' : sign(e.qty)}
                    </span>
                  </>
                );
                return (
                  <li key={e.key} className="part-history__item">
                    {link ? (
                      <button type="button" className="part-history__link" onClick={link}>
                        {body}
                        <ChevronRight size={16} className="history__chev flip-rtl" aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="part-history__link">
                        {body}
                        {canManage && e.type === 'move' && (
                          <button type="button" className="icon-btn part-history__remove" onClick={() => onDeleteMove(part, e.row)} aria-label={t('parts.history.deleteRecord')} title={t('parts.history.deleteRecord')}>
                            <X size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {canManage && usedAnywhere && <p className="field__hint">{t('parts.details.cannotDelete')}</p>}
        </section>

        {part.notes && (
          <div className="lead-detail__notes">
            <p className="lead-detail__sublabel">{t('parts.form.notes')}</p>
            <p>{part.notes}</p>
          </div>
        )}
        <AddedBy record={part} />
      </div>
    </Drawer>
  );
}
