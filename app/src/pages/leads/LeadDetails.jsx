// One lead: call or WhatsApp in one tap, move it through the pipeline, set the next follow-up,
// and turn it into a job when the customer says yes.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircle, Pencil, Phone, RotateCcw, Trash2, Wrench } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { formatPhone } from '../../lib/countries.js';
import { formatMoney } from '../../lib/money.js';
import { formatDateTime } from '../../lib/time.js';
import { STAGES, STAGE_TONE, isOpen, leadValue, whatsappLink } from '../../lib/leads.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { jobNumber } from '../../lib/jobs.js';
import { fetchJobsForLead } from '../../lib/jobsApi.js';
import { StatusBadge } from '../jobs/JobBits.jsx';
import { FollowUp, FollowUpPicker } from './LeadBits.jsx';
import '../../styles/jobs.css';

export default function LeadDetails({ open, lead, today, canDelete, onClose, onStage, onFollowUp, onEdit, onDelete }) {
  const { t, lang } = useI18n();
  const { company, timeZone } = useAuth();
  const options = useCompanyOptions();
  const navigate = useNavigate();
  // Jobs already made from this lead (null = still checking).
  const [jobs, setJobs] = useState({ leadId: null, rows: null });
  const leadId = lead?.id;
  const stage = lead?.stage;
  useEffect(() => {
    if (!open || !leadId || stage === 'lost') return undefined;
    let alive = true;
    fetchJobsForLead(leadId)
      .then((rows) => alive && setJobs({ leadId, rows }))
      .catch(() => alive && setJobs({ leadId, rows: [] }));
    return () => {
      alive = false;
    };
  }, [open, leadId, stage]);

  if (!lead) return null;
  const leadJobs = jobs.leadId === lead.id ? jobs.rows : null;
  const createJob = () => navigate(`/jobs?new=1&lead=${lead.id}`);

  const currency = company.currency;
  const wa = whatsappLink(lead.phone);
  const hasValue = lead.estimated_value !== null && lead.estimated_value !== undefined;
  const none = <span className="muted">—</span>;
  const rows = [
    ['fields.phone', lead.phone ? <bdi dir="ltr">{formatPhone(lead.phone)}</bdi> : none],
    ['fields.service', lead.service ? options.label('service', lead.service) : none],
    ['fields.area', lead.area || none],
    ['columns.source', options.label('lead_source', lead.source)],
    ['fields.value', hasValue ? <bdi className="num">{formatMoney(leadValue(lead, currency), currency, lang)}</bdi> : none],
  ];
  if (lead.stage === 'lost' && lead.lost_reason) rows.push(['details.lostReason', t(`lostReasons.${lead.lost_reason}`)]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={lead.name}
      description={`${t('leads.details.added', { date: formatDateTime(lead.created_at, timeZone, lang, { day: 'numeric', month: 'long', year: 'numeric' }) })} · ${options.label('lead_source', lead.source)}`}
      footer={
        <>
          {canDelete && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Trash2} onClick={() => onDelete(lead)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" icon={Pencil} onClick={() => onEdit(lead)}>
            {t('common.edit')}
          </Button>
        </>
      }
    >
      <div className="lead-detail">
        {lead.phone ? (
          <div className="lead-detail__contact">
            <a className="btn btn--secondary btn--md" href={`tel:${lead.phone}`}>
              <Phone size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.call')}</span>
            </a>
            <a className="btn btn--secondary btn--md btn--whatsapp" href={wa} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.whatsapp')}</span>
            </a>
          </div>
        ) : (
          <p className="muted lead-detail__nophone">{t('leads.details.noPhone')}</p>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label" id="lead-stage-label">
            {t('leads.details.stage')}
          </h3>
          <div className="stage-picker" role="radiogroup" aria-labelledby="lead-stage-label">
            {STAGES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={lead.stage === s}
                className={`stage-picker__opt stage-picker__opt--${STAGE_TONE[s]}${lead.stage === s ? ' is-on' : ''}`}
                onClick={() => onStage(lead, s)}
              >
                <span className="stage-picker__dot" aria-hidden="true" />
                {t(`stages.${s}`)}
              </button>
            ))}
          </div>
          {lead.stage === 'lost' && (
            <div className="lead-reopen">
              <p className="muted">{t('leads.details.lostNote')}</p>
              <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => onStage(lead, 'contacted')}>
                {t('leads.details.reopen')}
              </Button>
            </div>
          )}
        </section>

        {lead.stage !== 'lost' && (
          <section className="lead-detail__section">
            <h3 className="lead-detail__label">{t('leads.details.job')}</h3>
            {leadJobs === null ? null : leadJobs.length > 0 ? (
              <ul className="history">
                {leadJobs.map((j) => (
                  <li key={j.id}>
                    <button type="button" className="history__item" onClick={() => navigate(`/jobs?job=${j.id}`)}>
                      <span className="history__main">
                        <span className="history__title num">{jobNumber(j.number)}</span>
                      </span>
                      <span className="history__end">
                        <StatusBadge status={j.status} />
                      </span>
                      <ChevronRight size={16} className="history__chev flip-rtl" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={`lead-job${lead.stage === 'won' ? ' lead-job--won' : ''} fade-in`}>
                <p>{t(lead.stage === 'won' ? 'leads.details.wonNote' : 'leads.details.jobHint')}</p>
                <Button variant={lead.stage === 'won' ? 'cta' : 'secondary'} icon={Wrench} onClick={createJob}>
                  {t('leads.details.createJob')}
                </Button>
              </div>
            )}
            {leadJobs && leadJobs.length > 0 && (
              <button type="button" className="link-btn lead-job__another" onClick={createJob}>
                {t('leads.details.anotherJob')}
              </button>
            )}
          </section>
        )}

        {isOpen(lead) && (
          <section className="lead-detail__section">
            <FollowUpPicker
              id={`lead-follow-${lead.id}`}
              label={t('leads.details.followUp')}
              value={lead.follow_up_on || ''}
              onChange={(date) => onFollowUp(lead, date)}
              today={today}
              optional={false}
              status={lead.follow_up_on ? <FollowUp lead={lead} today={today} /> : null}
            />
          </section>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('leads.details.info')}</h3>
          <dl className="ledger ledger--plain">
            {rows.map(([key, value]) => (
              <div className="ledger__row" key={key}>
                <dt>{t(`leads.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {lead.notes && (
            <div className="lead-detail__notes">
              <p className="lead-detail__sublabel">{t('leads.fields.notes')}</p>
              <p>{lead.notes}</p>
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
