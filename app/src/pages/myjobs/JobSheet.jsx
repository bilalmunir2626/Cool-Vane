// One job of a technician: everything they need to know, big enough to tap with one hand, and "Start job" / "Finish job".
import { useEffect, useRef } from 'react';
import { Check, CheckCheck, MapPin, MessageCircle, Pencil, Phone, Play, RotateCcw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { JobPhotos } from '../../components/visit/Photos.jsx';
import { countryName, formatPhone } from '../../lib/countries.js';
import { hundredthsToString, jobNumber, toHundredths } from '../../lib/jobs.js';
import { SERVICES, whatsappLink } from '../../lib/leads.js';
import { dayOf, mapsLink } from '../../lib/myJobs.js';
import { formatMoment, toDateKey } from '../../lib/time.js';
import { canWork, minutesBetween, visitOpen } from '../../lib/visits.js';
import { dayLong, useDurationLabel, useTimeLabel } from '../dispatch/DispatchBits.jsx';
import { dayLabel } from '../jobs/JobBits.jsx';
import FinishJob, { useFinishForm } from './FinishJob.jsx';

/** Built-in services are translated, the company's own have a name. */
export function serviceOf(job, t) {
  return job.service_name || (SERVICES.includes(job.service) ? t(`services.${job.service}`) : null);
}

/** "9:12 AM", or with the day when it wasn't today. */
export function useMoment(today) {
  const { t, lang } = useI18n();
  const { timeZone } = useAuth();
  return (at) => {
    const time = formatMoment(at, timeZone, lang);
    const day = toDateKey(new Date(at), timeZone);
    return day === today ? time : t('jobs.dayAtTime', { day: dayLabel(day, lang, today, t), time });
  };
}

/** Working on it, or done: since when, how long, and a way back when it was pressed by mistake. */
function VisitState({ job, today, busy, onStep, onFinish }) {
  const { t } = useI18n();
  const durationLabel = useDurationLabel();
  const moment = useMoment(today);
  const { visit } = job;
  if (job.status === 'in_progress') {
    const minutes = minutesBetween(visit?.started_at, new Date());
    return (
      <div className="visit-state visit-state--now">
        <p className="visit-state__title">{t('visit.working')}</p>
        {visit?.started_at && (
          <p className="num">
            {t('visit.startedAt', { time: moment(visit.started_at) })}
            {minutes > 0 && ` · ${durationLabel(minutes)}`}
          </p>
        )}
        <Button variant="ghost" size="sm" icon={RotateCcw} loading={busy === 'undo'} disabled={Boolean(busy)} onClick={() => onStep('undo')}>
          {t('visit.undoStart')}
        </Button>
      </div>
    );
  }
  const minutes = minutesBetween(visit?.started_at, visit?.finished_at);
  const open = visitOpen(job, today);
  return (
    <div className="visit-state visit-state--done">
      <p className="visit-state__title">
        <CheckCheck size={18} strokeWidth={2} aria-hidden="true" />
        {t('jobStatuses.completed')}
      </p>
      {visit?.finished_at && (
        <p className="num">
          {t('visit.finishedAt', { time: moment(visit.finished_at) })}
          {minutes > 0 && ` · ${durationLabel(minutes)}`}
        </p>
      )}
      {visit?.signed && <p>{visit.signed_by ? t('visit.signedBy', { name: visit.signed_by }) : t('visit.signed')}</p>}
      {open && (
        <div className="visit-state__buttons">
          <Button variant="secondary" size="sm" icon={Pencil} disabled={Boolean(busy)} onClick={onFinish}>
            {t('visit.change')}
          </Button>
          {job.can_reopen && (
            <Button variant="ghost" size="sm" icon={RotateCcw} loading={busy === 'reopen'} disabled={Boolean(busy)} onClick={() => onStep('reopen')}>
              {t('visit.reopen')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function JobInfo({ job, today, busy, onStep, onFinish }) {
  const { t, lang } = useI18n();
  const { company, access } = useAuth();
  const timeLabel = useTimeLabel();
  const durationLabel = useDurationLabel();
  const { customer } = job;
  const map = mapsLink(customer, countryName(company.country, lang));
  const day = dayOf(job);
  const works = canWork(job);
  let when = t('myJobs.noDate');
  if (job.status === 'completed') when = t('myJobs.doneOn', { date: dayLong(day, lang) });
  else if (day) when = day === today ? `${t('myJobs.today')}${lang === 'ar' ? '،' : ','} ${dayLong(day, lang)}` : dayLong(day, lang);
  return (
    <div className="lead-detail">
      {works && (job.status === 'in_progress' || job.status === 'completed') && <VisitState job={job} today={today} busy={busy} onStep={onStep} onFinish={onFinish} />}

      {customer.phone ? (
        <div className="lead-detail__contact">
          <a className="btn btn--secondary btn--md" href={`tel:${customer.phone}`}>
            <Phone size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
            <span className="btn__label">{t('myJobs.call')}</span>
          </a>
          <a className="btn btn--secondary btn--md btn--whatsapp" href={whatsappLink(customer.phone)} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
            <span className="btn__label">{t('myJobs.whatsapp')}</span>
          </a>
        </div>
      ) : (
        <p className="muted lead-detail__nophone">{t(access.hidePhones ? 'myJobs.phoneHidden' : 'myJobs.noPhone')}</p>
      )}

      <section className="lead-detail__section">
        <h3 className="lead-detail__label">{t('dispatch.when')}</h3>
        <p className="my-job__big">{when}</p>
        {job.status !== 'completed' && day && (
          <p className="my-job__big num">
            <bdi>{timeLabel(job)}</bdi>
            {job.start_time && <span className="muted"> · {durationLabel(job.duration_min || 60)}</span>}
          </p>
        )}
      </section>

      <section className="lead-detail__section">
        <h3 className="lead-detail__label">{t('myJobs.address')}</h3>
        {map ? (
          <>
            <p className="my-job__big">{[customer.address, customer.area].filter(Boolean).join(', ')}</p>
            <a className="btn btn--secondary btn--md my-job__map" href={map} target="_blank" rel="noopener noreferrer">
              <MapPin size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('myJobs.map')}</span>
            </a>
          </>
        ) : (
          <p className="muted">{t('myJobs.noAddress')}</p>
        )}
      </section>

      {job.description && (
        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('myJobs.work')}</h3>
          <p className="my-job__text">{job.description}</p>
        </section>
      )}

      {job.parts.length > 0 && (
        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t(job.status === 'completed' ? 'myJobs.partsUsed' : 'myJobs.parts')}</h3>
          <ul className="my-job__parts">
            {job.parts.map((p, i) => (
              // The same part can be on a job twice.
              // eslint-disable-next-line react/no-array-index-key
              <li key={i}>
                <span>{p.name}</span>
                <bdi className="num">
                  × {hundredthsToString(toHundredths(String(p.quantity)) ?? 100)}
                  {p.unit && p.unit !== 'piece' ? ` ${t(`parts.unitShort.${p.unit}`)}` : ''}
                </bdi>
              </li>
            ))}
          </ul>
        </section>
      )}

      {job.notes && (
        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('myJobs.notes')}</h3>
          <p className="my-job__text">{job.notes}</p>
        </section>
      )}

      {job.visit?.note && (
        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('visit.yourNote')}</h3>
          <p className="my-job__text">{job.visit.note}</p>
        </section>
      )}

      {works && (job.status === 'in_progress' || job.photos.length > 0) && (
        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('visit.photos')}</h3>
          <JobPhotos companyId={company.id} job={job} editable={visitOpen(job, today)} />
        </section>
      )}

      {customer.phone && (
        <p className="muted">
          {t('leads.fields.phone')}: <bdi dir="ltr">{formatPhone(customer.phone)}</bdi>
        </p>
      )}
    </div>
  );
}

function Panel({ open, job, today, view, busy, onView, onClose, onStep }) {
  const { t } = useI18n();
  const top = useRef(null);
  const done = job.status === 'completed';
  const canFinish = canWork(job) && visitOpen(job, today);
  const finishing = view === 'finish' && canFinish;
  const { form, change, data } = useFinishForm(job, finishing);

  // The other view starts at its top. When the button that was pressed is gone, the keyboard stays inside the panel.
  const shown = useRef(finishing);
  useEffect(() => {
    if (shown.current !== finishing) top.current?.closest('.sheet__body').scrollTo({ top: 0 });
    shown.current = finishing;
    if (document.activeElement === document.body) top.current?.closest('.sheet__panel').focus({ preventScroll: true });
  }, [finishing, job.status]);

  let footer = null;
  if (finishing) {
    footer = (
      <>
        <Button variant="secondary" disabled={Boolean(busy)} onClick={() => onView('job')}>
          {t('common.back')}
        </Button>
        <Button icon={Check} loading={busy === 'finish'} disabled={Boolean(busy)} onClick={() => onStep('finish', data)}>
          {t(done ? 'common.save' : 'visit.finish')}
        </Button>
      </>
    );
  } else if (canWork(job) && job.status === 'scheduled') {
    footer = (
      <Button icon={Play} loading={busy === 'start'} disabled={Boolean(busy)} onClick={() => onStep('start')} className="btn--wide">
        {t('visit.start')}
      </Button>
    );
  } else if (canFinish && !done) {
    footer = (
      <Button icon={Check} disabled={Boolean(busy)} onClick={() => onView('finish')} className="btn--wide">
        {t('visit.finish')}
      </Button>
    );
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      dismissable={busy !== 'finish'}
      title={`${jobNumber(job.number)} · ${job.customer.name}`}
      description={finishing ? t(done ? 'visit.changeTitle' : 'visit.finish') : [serviceOf(job, t), t(`jobStatuses.${job.status}`)].filter(Boolean).join(' · ')}
      footer={footer}
    >
      <div ref={top} key={finishing ? 'finish' : 'job'} className="visit-view">
        {finishing ? <FinishJob job={job} form={form} onChange={change} /> : <JobInfo job={job} today={today} busy={busy} onStep={onStep} onFinish={() => onView('finish')} />}
      </div>
    </Drawer>
  );
}

/** view: 'job' or 'finish'. busy: the step that is being saved. onStep(step, data). */
export default function JobSheet({ job, ...props }) {
  return job ? <Panel key={job.id} job={job} {...props} /> : null;
}
