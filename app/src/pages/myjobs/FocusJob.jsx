// The job that matters now, on top of the page: the one they work on, or the next one of today. With the way there,
// the customer's phone, and one large button: "Start job" or "Finish job".
import { Check, MapPin, Phone, Play } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button } from '../../components/ui/index.js';
import { countryName } from '../../lib/countries.js';
import { jobNumber } from '../../lib/jobs.js';
import { mapsLink } from '../../lib/myJobs.js';
import { minutesBetween } from '../../lib/visits.js';
import { useDurationLabel, useTimeLabel } from '../dispatch/DispatchBits.jsx';
import { serviceOf, useMoment } from './JobSheet.jsx';

export default function FocusJob({ job, today, busy, onOpen, onStart, onFinish }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const timeLabel = useTimeLabel();
  const durationLabel = useDurationLabel();
  const moment = useMoment(today);
  const { customer } = job;
  const working = job.status === 'in_progress';
  const map = mapsLink(customer, countryName(company.country, lang));
  const since = job.visit?.started_at;
  const minutes = minutesBetween(since, new Date());
  let when = timeLabel(job);
  if (working) when = since ? [t('visit.startedAt', { time: moment(since) }), minutes > 0 && durationLabel(minutes)].filter(Boolean).join(' · ') : t('visit.working');
  return (
    <article className={`focus-job${working ? ' focus-job--now' : ''}`}>
      <button type="button" className="focus-job__open" onClick={() => onOpen(job)}>
        <span className="focus-job__when num">{when}</span>
        <span className="focus-job__name">{customer.name}</span>
        <span className="focus-job__what">
          <bdi className="num">{jobNumber(job.number)}</bdi>
          {serviceOf(job, t) && ` · ${serviceOf(job, t)}`}
        </span>
        {(customer.address || customer.area) && (
          <span className="my-job__place">
            <MapPin size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>{[customer.address, customer.area].filter(Boolean).join(' · ')}</span>
          </span>
        )}
      </button>
      <div className="focus-job__actions">
        {map && (
          <a className="btn btn--secondary btn--lg btn--icon-only" href={map} target="_blank" rel="noopener noreferrer" aria-label={t('myJobs.map')}>
            <MapPin size={20} strokeWidth={1.9} aria-hidden="true" />
          </a>
        )}
        {customer.phone && (
          <a className="btn btn--secondary btn--lg btn--icon-only" href={`tel:${customer.phone}`} aria-label={t('myJobs.call')}>
            <Phone size={20} strokeWidth={1.9} aria-hidden="true" />
          </a>
        )}
        {working ? (
          <Button size="lg" icon={Check} disabled={Boolean(busy)} onClick={() => onFinish(job)}>
            {t('visit.finish')}
          </Button>
        ) : (
          <Button size="lg" icon={Play} loading={busy === 'start'} disabled={Boolean(busy)} onClick={() => onStart(job)}>
            {t('visit.start')}
          </Button>
        )}
      </div>
    </article>
  );
}
