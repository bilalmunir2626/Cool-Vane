// Phones: a week strip to pick the day (swipe it for the next or previous week),
// then that day's jobs grouped by technician. Tap a job to see it or reschedule it.
import { useRef } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Button, EmptyState } from '../../components/ui/index.js';
import { UNASSIGNED, dayOfWeek, formatTime, jobInterval, laneOf, sortByTime } from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { formatDateKey } from '../../lib/time.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { StatusBadge } from '../jobs/JobBits.jsx';
import { JobFlags, TechAvatar, techName, useDurationLabel, useJobsCount } from './DispatchBits.jsx';

const SWIPE = 48; // px sideways before a swipe changes the week

function WeekStrip({ days, date, today, weekend, counts, onSelect, onStep, direction }) {
  const { t, lang, dir } = useI18n();
  const jobsCount = useJobsCount();
  const start = useRef(null);
  const swiped = useRef(false);
  const rtl = dir === 'rtl';
  return (
    <div
      className="strip"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        swiped.current = false;
      }}
      onClickCapture={(e) => {
        // The tap that ended a swipe must not also pick a day of the old week.
        if (swiped.current) {
          swiped.current = false;
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s) return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(e.clientY - s.y) * 1.5) return;
        // Swiping towards the start of the line shows the next week (left in English, right in Arabic).
        swiped.current = true;
        setTimeout(() => {
          swiped.current = false;
        }, 0);
        onStep((dx < 0) !== rtl ? 1 : -1);
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      <button type="button" className="icon-btn strip__arrow" onClick={() => onStep(-1)} aria-label={t('dispatch.prevWeek')}>
        <ChevronLeft size={20} className="flip-rtl" aria-hidden="true" />
      </button>
      <div className={`strip__days strip__days--${direction}`} key={days[0]} role="tablist" aria-label={t('dispatch.pickDay')}>
        {days.map((d) => {
          const count = counts.get(d) || 0;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === date}
              className={`strip__day${d === date ? ' is-on' : ''}${d === today ? ' is-today' : ''}${weekend.includes(dayOfWeek(d)) ? ' is-weekend' : ''}`}
              onClick={() => onSelect(d)}
              aria-label={`${formatDateKey(d, lang, { weekday: 'long', day: 'numeric', month: 'long' })}${count ? ` · ${jobsCount(count)}` : ''}`}
            >
              <span className="strip__dow">{formatDateKey(d, lang, { weekday: lang === 'ar' ? 'narrow' : 'short' })}</span>
              <span className="strip__num num">{formatDateKey(d, lang, { day: 'numeric' })}</span>
              <span className={`strip__dot${count ? ' has-jobs' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <button type="button" className="icon-btn strip__arrow" onClick={() => onStep(1)} aria-label={t('dispatch.nextWeek')}>
        <ChevronRight size={20} className="flip-rtl" aria-hidden="true" />
      </button>
    </div>
  );
}

function AgendaJob({ job, clash, fresh, onOpen }) {
  const { t, lang } = useI18n();
  const options = useCompanyOptions();
  const durationLabel = useDurationLabel();
  const iv = jobInterval(job);
  const meta = [job.customer?.area, job.service && options.label('service', job.service)].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className={`ag-job status--${job.status}${clash ? ' has-clash' : ''}${fresh ? ' is-fresh' : ''}`} onClick={() => onOpen(job)}>
        <span className="ag-job__when num">
          {iv ? (
            <>
              <bdi className="ag-job__start">{formatTime(iv.start, lang)}</bdi>
              <span className="ag-job__len">{durationLabel(iv.end - iv.start)}</span>
            </>
          ) : (
            <span className="ag-job__any">{t('dispatch.anyTime')}</span>
          )}
        </span>
        <span className="ag-job__body">
          <span className="ag-job__top">
            <bdi className="ag-job__num num">{jobNumber(job.number)}</bdi>
            <JobFlags job={job} clash={clash} />
            {job.status !== 'scheduled' && <StatusBadge status={job.status} />}
          </span>
          <span className="ag-job__name">{job.customer?.name}</span>
          {meta && <span className="ag-job__meta">{meta}</span>}
        </span>
      </button>
    </li>
  );
}

export default function PhoneAgenda({ days, date, today, weekend, lanes, jobs, clashes, filter, onFilter, freshId, canEdit, direction, onSelectDate, onStep, onOpen, onCreate, trayCount, onOpenTray }) {
  const { t, lang } = useI18n();
  const counts = new Map();
  for (const j of jobs) {
    if (filter !== 'all' && laneOf(j) !== filter) continue;
    counts.set(j.scheduled_on, (counts.get(j.scheduled_on) || 0) + 1);
  }
  const dayJobs = jobs.filter((j) => j.scheduled_on === date && (filter === 'all' || laneOf(j) === filter));
  const sections = lanes
    .map((lane) => ({ lane, list: sortByTime(dayJobs.filter((j) => laneOf(j) === lane.id)) }))
    .filter((s) => s.list.length > 0);

  return (
    <div className="agenda">
      <WeekStrip days={days} date={date} today={today} weekend={weekend} counts={counts} onSelect={onSelectDate} onStep={onStep} direction={direction} />

      {lanes.length > 1 && (
        <div className="agenda__filters" role="radiogroup" aria-label={t('dispatch.technicians')}>
          <button type="button" role="radio" aria-checked={filter === 'all'} className={`chip${filter === 'all' ? ' is-on' : ''}`} onClick={() => onFilter('all')}>
            <span>{t('dispatch.everyone')}</span>
          </button>
          {lanes.map((lane) => (
            <button key={lane.id} type="button" role="radio" aria-checked={filter === lane.id} className={`chip chip--tech${filter === lane.id ? ' is-on' : ''}`} onClick={() => onFilter(lane.id)}>
              <TechAvatar staff={lane.staff} size={20} />
              <span>{lane.staff ? lane.staff.name : t('dispatch.unassigned')}</span>
            </button>
          ))}
        </div>
      )}

      {trayCount > 0 && (
        <button type="button" className="agenda__tray" onClick={onOpenTray}>
          <CalendarClock size={18} strokeWidth={1.9} aria-hidden="true" />
          <span>{t('dispatch.tray.button', { count: trayCount })}</span>
          <ChevronRight size={18} className="flip-rtl agenda__tray-chev" aria-hidden="true" />
        </button>
      )}

      <h2 className="agenda__day">{formatDateKey(date, lang, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>

      {sections.length === 0 ? (
        <EmptyState
          compact
          icon={CalendarClock}
          title={t('dispatch.emptyDay')}
          text={canEdit ? t('dispatch.emptyDayText') : null}
          action={
            canEdit && (
              <Button variant="secondary" icon={Plus} onClick={() => onCreate({ scheduledOn: date, technicianId: filter !== 'all' && filter !== UNASSIGNED ? filter : '' })}>
                {t('jobs.add')}
              </Button>
            )
          }
        />
      ) : (
        <div className={`agenda__list agenda__list--${direction}`} key={`${date}|${filter}`}>
          {sections.map(({ lane, list }) => (
            <section key={lane.id} className={`agenda__section${lane.staff ? ` tech--${lane.staff.color}` : ''}`}>
              <h3 className="agenda__tech">
                <TechAvatar staff={lane.staff} size={24} />
                <span>{lane.staff ? techName(lane.staff, t) : t('dispatch.unassigned')}</span>
                <span className="agenda__tech-count num">{list.length}</span>
              </h3>
              <ul className="agenda__jobs">
                {list.map((j) => (
                  <AgendaJob key={j.id} job={j} clash={clashes.has(j.id)} fresh={freshId === j.id} onOpen={onOpen} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
