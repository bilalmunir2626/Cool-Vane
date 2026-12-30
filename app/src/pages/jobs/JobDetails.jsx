// One job: contact the customer, change the status in one tap, see the money and the parts.
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Lock, MessageCircle, Pencil, Phone, Receipt, Trash2, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { AddedBy } from '../../components/RecordNotes.jsx';
import { Button, Drawer, Skeleton } from '../../components/ui/index.js';
import { formatPhone } from '../../lib/countries.js';
import { formatMoney, toMinor } from '../../lib/money.js';
import { formatDateKey } from '../../lib/time.js';
import { hundredthsToString, jobCanBeDeleted, jobMoney, jobNumber, toHundredths } from '../../lib/jobs.js';
import { whatsappLink } from '../../lib/leads.js';
import { fetchJobParts } from '../../lib/jobsApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useStaff } from '../../lib/useStaff.js';
import { canMove } from '../../lib/dispatch.js';
import { activeInvoice, invoiceNumber } from '../../lib/invoices.js';
import { TechAvatar, techName, useDurationLabel, useTimeLabel } from '../dispatch/DispatchBits.jsx';
import '../../styles/dispatch.css';
import FromTechnician from './FromTechnician.jsx';
import { JobDay, ProfitBox, StatusPicker } from './JobBits.jsx';

/** onReschedule (optional): shows a "Reschedule" button for jobs still to do. */
export default function JobDetails({ open, job, today, canDelete, onClose, onStatus, onEdit, onDelete, onOpenCustomer, onReschedule }) {
  const { t, lang } = useI18n();
  const { company, can } = useAuth();
  const navigate = useNavigate();
  const options = useCompanyOptions();
  const staff = useStaff();
  const timeLabel = useTimeLabel();
  const durationLabel = useDurationLabel();
  const statusLabelId = useId();
  const [parts, setParts] = useState({ jobId: null, rows: null, failed: false });

  // Parts are loaded when the panel opens, and again when the job's parts cost changes.
  const jobId = job?.id;
  const partsCost = job?.parts_cost;
  useEffect(() => {
    if (!open || !jobId) return undefined;
    let alive = true;
    setParts((p) => (p.jobId === jobId ? p : { jobId, rows: null, failed: false }));
    fetchJobParts(jobId)
      .then((rows) => alive && setParts({ jobId, rows, failed: false }))
      .catch(() => alive && setParts({ jobId, rows: [], failed: true }));
    return () => {
      alive = false;
    };
  }, [open, jobId, partsCost]);

  if (!job) return null;

  const currency = company.currency;
  const customer = job.customer || {};
  const money = jobMoney(job, currency);
  const none = <span className="muted">—</span>;
  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const partRows = parts.jobId === job.id ? parts.rows : null;
  // Done jobs are kept as a record. Owners and admins see why there is no Delete button.
  const deletable = jobCanBeDeleted(job);
  // A job with an invoice follows the invoice: its status, customer and charge are changed there.
  const invoice = activeInvoice(job);
  const canInvoice = can('invoices');
  const lockNote = canDelete && !deletable ? t(job.status === 'completed' ? 'jobs.details.lockedDone' : 'jobs.details.lockedWasDone') : null;

  const rows = [
    ['jobs.form.service', job.service ? options.label('service', job.service) : none],
    ['jobs.details.source', job.source ? options.label('lead_source', job.source) : none],
  ];
  const tech = job.technician_id ? staff.byId.get(job.technician_id) || null : null;
  const hasTime = Boolean(job.scheduled_on && job.start_time);
  if (job.status === 'completed' && job.done_on) rows.push(['jobs.form.doneOn', formatDateKey(job.done_on, lang, { day: 'numeric', month: 'long', year: 'numeric' })]);
  if (customer.area) rows.push(['leads.fields.area', customer.area]);
  if (job.lead_id) rows.push(['jobs.details.fromLead', t('jobs.details.fromLeadYes')]);

  const partLines =
    partRows === null ? (
      <div className="ledger__row ledger__row--sub" aria-hidden="true">
        <Skeleton width="55%" height={12} />
        <Skeleton width={60} height={12} />
      </div>
    ) : (
      partRows.map((p) => (
        <div className="ledger__row ledger__row--sub" key={p.id}>
          <dt>
            {p.name}
            <span className="muted num">
              {' '}
              × {hundredthsToString(toHundredths(String(p.quantity)) ?? 100)}
            </span>
          </dt>
          <dd className="num">
            {fmt(toMinor(p.total_cost, currency) ?? 0)}
            {p.unit_price !== null && p.unit_price !== undefined && (
              <span className="muted job-part-price"> · {t('jobs.details.soldFor', { value: formatMoney(toMinor(p.price_total ?? 0, currency) ?? 0, currency, lang) })}</span>
            )}
          </dd>
        </div>
      ))
    );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${jobNumber(job.number)} · ${customer.name || ''}`}
      description={[job.service ? options.label('service', job.service) : null, t(`jobStatuses.${job.status}`)].filter(Boolean).join(' · ')}
      footer={
        <>
          {canDelete && deletable && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Trash2} onClick={() => onDelete(job)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" icon={UserRound} onClick={() => onOpenCustomer(job.customer_id)}>
            {t('jobs.details.customer')}
          </Button>
          <Button variant="secondary" icon={Pencil} onClick={() => onEdit(job)}>
            {t('common.edit')}
          </Button>
        </>
      }
    >
      <div className="lead-detail">
        {customer.phone ? (
          <div className="lead-detail__contact">
            <a className="btn btn--secondary btn--md" href={`tel:${customer.phone}`}>
              <Phone size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.call')}</span>
            </a>
            <a className="btn btn--secondary btn--md btn--whatsapp" href={whatsappLink(customer.phone)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.whatsapp')}</span>
            </a>
          </div>
        ) : (
          <p className="muted lead-detail__nophone">{t('leads.details.noPhone')}</p>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label" id={statusLabelId}>
            {t('jobs.form.status')}
          </h3>
          <StatusPicker value={job.status} onChange={(s) => onStatus(job, s)} labelId={statusLabelId} disabled={Boolean(invoice)} />
          {job.status === 'completed' && (
            <p className={`lead-detail__note${money.charge === 0 ? ' lead-detail__note--warn' : ''}`}>
              {money.charge === 0
                ? t('jobs.details.doneNoCharge')
                : t('jobs.details.doneNote', { value: formatMoney(money.charge, currency, lang), date: formatDateKey(job.done_on, lang, { day: 'numeric', month: 'long' }) })}
            </p>
          )}
          {lockNote && (
            <p className="lead-detail__note job-lock-note">
              <Lock size={15} strokeWidth={2} aria-hidden="true" />
              <span>{lockNote}</span>
            </p>
          )}
        </section>

        {(invoice || (canInvoice && job.status === 'completed')) && (
          <section className="lead-detail__section">
            <h3 className="lead-detail__label">{t('jobs.details.invoice')}</h3>
            <div className="job-invoice">
              {/* The note also says why the status can't be changed here, so everyone sees it. */}
              <p className="job-invoice__text">
                {invoice ? t('jobs.details.invoicedNote', { number: invoiceNumber(invoice.number) }) : t('jobs.details.notInvoiced')}
              </p>
              {!canInvoice ? null : invoice ? (
                <Button variant="secondary" size="sm" icon={Receipt} onClick={() => navigate(`/invoices?invoice=${invoice.id}`)}>
                  {t('jobs.details.openInvoice', { number: invoiceNumber(invoice.number) })}
                </Button>
              ) : (
                <Button size="sm" icon={Receipt} onClick={() => navigate(`/invoices?new=1&job=${job.id}`)}>
                  {t('jobs.details.createInvoice')}
                </Button>
              )}
            </div>
          </section>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('dispatch.when')}</h3>
          <div className="when-card">
            <dl className="ledger ledger--plain when-card__list">
              <div className="ledger__row">
                <dt>{t('jobs.form.scheduledOn')}</dt>
                <dd>{job.scheduled_on ? <JobDay job={{ ...job, done_on: null, status: job.status === 'completed' ? 'cancelled' : job.status }} today={today} withTime={false} /> : none}</dd>
              </div>
              <div className="ledger__row">
                <dt>{t('dispatch.time')}</dt>
                <dd className="num">
                  {job.scheduled_on ? <bdi>{timeLabel(job)}</bdi> : none}
                  {hasTime && <span className="muted"> · {durationLabel(job.duration_min || 60)}</span>}
                </dd>
              </div>
              <div className="ledger__row">
                <dt>{t('dispatch.technician')}</dt>
                <dd className="when-card__tech">
                  <TechAvatar staff={tech} size={22} />
                  <span>{job.technician_id && !tech ? '…' : techName(tech, t)}</span>
                </dd>
              </div>
            </dl>
            {onReschedule && canMove(job) && (
              <Button variant="secondary" size="sm" icon={CalendarClock} onClick={() => onReschedule(job)} className="when-card__btn">
                {t('dispatch.reschedule.button')}
              </Button>
            )}
          </div>
        </section>

        <FromTechnician open={open} job={job} />

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('jobs.form.money')}</h3>
          <ProfitBox
            charge={money.charge}
            parts={money.parts}
            profit={money.profit}
            margin={money.margin}
            currency={currency}
            lines={partRows && partRows.length === 0 ? null : partLines}
            breakdown={money.partsPrice > 0 ? { service: money.service, partsPrice: money.partsPrice } : null}
          />
          {parts.failed && <p className="field__hint">{t('jobs.details.partsFailed')}</p>}
        </section>

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('leads.details.info')}</h3>
          <dl className="ledger ledger--plain">
            {rows.map(([key, value]) => (
              <div className="ledger__row" key={key}>
                <dt>{t(key)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            {customer.phone && (
              <div className="ledger__row">
                <dt>{t('leads.fields.phone')}</dt>
                <dd>
                  <bdi dir="ltr">{formatPhone(customer.phone)}</bdi>
                </dd>
              </div>
            )}
          </dl>
          {[
            ['customers.fields.address', customer.address],
            ['jobs.form.description', job.description],
            ['jobs.form.notes', job.notes],
          ]
            .filter(([, v]) => v)
            .map(([key, v]) => (
              <div className="lead-detail__notes" key={key}>
                <p className="lead-detail__sublabel">{t(key)}</p>
                <p>{v}</p>
              </div>
            ))}
        </section>
        <AddedBy record={job} />
      </div>
    </Drawer>
  );
}
