// "To schedule": open jobs with no day yet, and open jobs whose day has passed.
// Drag one onto the board (computer), or tap it to pick a day and technician (phone).
import { CalendarCheck2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { canMove } from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { shortDate } from '../leads/LeadBits.jsx';
import { StatusBadge } from '../jobs/JobBits.jsx';

function Item({ job, today, overdue, canEdit, drag, onOpen, onStartDrag }) {
  const { t, lang } = useI18n();
  const options = useCompanyOptions();
  const movable = canEdit && canMove(job);
  const meta = [job.customer?.area, job.service && options.label('service', job.service)].filter(Boolean).join(' · ');
  return (
    <li>
      <button
        type="button"
        className={`tray-job${movable ? ' is-movable' : ''}${drag?.job.id === job.id ? ' is-ghosted' : ''}`}
        onClick={() => onOpen(job)}
        onPointerDown={movable ? (e) => onStartDrag(e, job, { grabMin: 15 }) : undefined}
        data-job={job.id}
      >
        <span className="tray-job__top">
          <bdi className="tray-job__num num">{jobNumber(job.number)}</bdi>
          {overdue ? <span className="tray-job__late">{t('jobs.late', { date: shortDate(job.scheduled_on, lang, today) })}</span> : job.status === 'in_progress' && <StatusBadge status={job.status} />}
        </span>
        <span className="tray-job__name">{job.customer?.name}</span>
        {meta && <span className="tray-job__meta">{meta}</span>}
      </button>
    </li>
  );
}

export default function JobsTray({ groups, today, canEdit, drag, onOpen, onStartDrag, phone = false }) {
  const { t } = useI18n();
  const { unscheduled, overdue } = groups;
  const total = unscheduled.length + overdue.length;
  const over = drag?.target?.type === 'tray';
  const canDropHere = canEdit && drag && drag.job.scheduled_on;

  return (
    <aside className={`tray${phone ? ' tray--phone' : ''}${over ? ' is-over' : ''}`} data-drop={canDropHere ? 'tray' : undefined} aria-label={t('dispatch.tray.title')}>
      {!phone && (
        <div className="tray__head">
          <h2 className="tray__title">{t('dispatch.tray.title')}</h2>
          <span className="tray__count num">{total}</span>
        </div>
      )}
      {!phone && canEdit && total > 0 && <p className="tray__hint">{t('dispatch.tray.hint')}</p>}
      {total === 0 ? (
        <div className="tray__empty">
          <CalendarCheck2 size={26} strokeWidth={1.6} aria-hidden="true" />
          <p>{t('dispatch.tray.empty')}</p>
        </div>
      ) : (
        <div className="tray__body">
          {overdue.length > 0 && (
            <section className="tray__group">
              <h3 className="tray__label tray__label--late">
                {t('dispatch.tray.overdue')} <span className="num">{overdue.length}</span>
              </h3>
              <ul className="tray__list">
                {overdue.map((j) => (
                  <Item key={j.id} job={j} today={today} overdue canEdit={canEdit} drag={drag} onOpen={onOpen} onStartDrag={onStartDrag} />
                ))}
              </ul>
            </section>
          )}
          {unscheduled.length > 0 && (
            <section className="tray__group">
              <h3 className="tray__label">
                {t('dispatch.tray.noDay')} <span className="num">{unscheduled.length}</span>
              </h3>
              <ul className="tray__list">
                {unscheduled.map((j) => (
                  <Item key={j.id} job={j} today={today} canEdit={canEdit} drag={drag} onOpen={onOpen} onStartDrag={onStartDrag} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {canDropHere && <div className="tray__drop">{t('dispatch.tray.dropHere')}</div>}
    </aside>
  );
}
