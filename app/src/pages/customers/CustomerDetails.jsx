// One customer: contact in one tap, totals, and every job they ever had.
import { ChevronRight, MessageCircle, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { AddedBy } from '../../components/RecordNotes.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { formatPhone } from '../../lib/countries.js';
import { formatMoney } from '../../lib/money.js';
import { formatDateTime } from '../../lib/time.js';
import { jobMoney, jobNumber } from '../../lib/jobs.js';
import { whatsappLink } from '../../lib/leads.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { JobDay, StatusBadge } from '../jobs/JobBits.jsx';
import { shortDate } from '../leads/LeadBits.jsx';

/** withJobs: Jobs is open for this person, so the history, the totals and "New job" are shown. */
export default function CustomerDetails({ open, customer, jobs, totals, today, canDelete, withJobs, onClose, onEdit, onDelete, onNewJob, onOpenJob }) {
  const { t, lang } = useI18n();
  const { company, timeZone } = useAuth();
  const options = useCompanyOptions();
  if (!customer) return null;

  const currency = company.currency;
  const sum = totals || { jobs: 0, spent: 0, lastVisit: null, open: 0 };
  const history = [...jobs].sort((a, b) => b.number - a.number);
  const none = <span className="muted">—</span>;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={customer.name}
      description={t('customers.since', { date: formatDateTime(customer.created_at, timeZone, lang, { month: 'long', year: 'numeric' }) })}
      footer={
        <>
          {canDelete && sum.jobs === 0 && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Trash2} onClick={() => onDelete(customer)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" icon={Pencil} onClick={() => onEdit(customer)}>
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

        {withJobs && (
          <>
            <div className="mini-stats">
              <div className="mini-stat">
                <span className="mini-stat__label">{t('customers.totals.jobs')}</span>
                <span className="mini-stat__value num">{sum.jobs}</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat__label">{t('customers.totals.spent')}</span>
                <span className="mini-stat__value num">
                  <bdi>{formatMoney(sum.spent, currency, lang)}</bdi>
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat__label">{t('customers.totals.lastVisit')}</span>
                <span className="mini-stat__value">{sum.lastVisit ? shortDate(sum.lastVisit, lang, today) : '—'}</span>
              </div>
            </div>

            <section className="lead-detail__section">
              <div className="section-head">
                <h3 className="lead-detail__label">{t('customers.history')}</h3>
                <Button size="sm" variant="cta" icon={Plus} onClick={() => onNewJob(customer)}>
                  {t('customers.newJob')}
                </Button>
              </div>
              {history.length === 0 ? (
                <p className="history-empty">{t('customers.noJobs')}</p>
              ) : (
                <ul className="history">
                  {history.map((j) => (
                    <li key={j.id}>
                      <button type="button" className="history__item" onClick={() => onOpenJob(j)}>
                        <span className="history__main">
                          <span className="history__title">
                            <span className="num">{jobNumber(j.number)}</span>
                            {j.service && <span> · {options.label('service', j.service)}</span>}
                          </span>
                          <span className="history__meta">
                            <JobDay job={j} today={today} />
                          </span>
                        </span>
                        <span className="history__end">
                          <StatusBadge status={j.status} />
                          {j.status !== 'cancelled' && (
                            <bdi className="history__money num">{formatMoney(jobMoney(j, currency).charge, currency, lang)}</bdi>
                          )}
                        </span>
                        <ChevronRight size={16} className="history__chev flip-rtl" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('leads.details.info')}</h3>
          <dl className="ledger ledger--plain">
            <div className="ledger__row">
              <dt>{t('leads.fields.phone')}</dt>
              <dd>{customer.phone ? <bdi dir="ltr">{formatPhone(customer.phone)}</bdi> : none}</dd>
            </div>
            <div className="ledger__row">
              <dt>{t('leads.fields.area')}</dt>
              <dd>{customer.area || none}</dd>
            </div>
            {customer.lead_id && (
              <div className="ledger__row">
                <dt>{t('jobs.details.fromLead')}</dt>
                <dd>{t('jobs.details.fromLeadYes')}</dd>
              </div>
            )}
          </dl>
          {[
            ['customers.fields.address', customer.address],
            ['leads.fields.notes', customer.notes],
          ]
            .filter(([, v]) => v)
            .map(([key, v]) => (
              <div className="lead-detail__notes" key={key}>
                <p className="lead-detail__sublabel">{t(key)}</p>
                <p>{v}</p>
              </div>
            ))}
          {canDelete && sum.jobs > 0 && <p className="field__hint">{t('customers.cannotDelete')}</p>}
        </section>
        <AddedBy record={customer} />
      </div>
    </Drawer>
  );
}
