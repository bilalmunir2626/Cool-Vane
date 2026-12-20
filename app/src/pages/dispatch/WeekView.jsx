// Week board: one row per technician, one column per day.
// Drag a job to another day or technician (its time stays the same). Click a day to open it.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Plus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { bookedMinutes, canMove, dayOfWeek, formatTime, groupByCell, jobInterval, laneOf } from '../../lib/dispatch.js';
import { formatDateKey } from '../../lib/time.js';
import { JobFlags, TechAvatar, techName, useDurationLabel, useJobLabel, useJobsCount } from './DispatchBits.jsx';

function Chip({ job, lane, clash, fresh, canEdit, ghosted, onOpen, onStartDrag }) {
  const { t, lang } = useI18n();
  const jobLabel = useJobLabel();
  const iv = jobInterval(job);
  const movable = canEdit && canMove(job);
  return (
    <li>
      <button
        type="button"
        className={`wk-job status--${job.status}${lane.staff ? ` tech--${lane.staff.color}` : ''}${clash ? ' has-clash' : ''}${fresh ? ' is-fresh' : ''}${ghosted ? ' is-ghosted' : ''}${movable ? ' is-movable' : ''}`}
        onClick={() => onOpen(job)}
        onPointerDown={movable ? (e) => onStartDrag(e, job, { grabMin: 15 }) : undefined}
        aria-label={jobLabel(job, lane.staff)}
        data-job={job.id}
      >
        <span className="wk-job__time num">
          <bdi>{iv ? formatTime(iv.start, lang) : t('dispatch.anyTime')}</bdi>
          <JobFlags job={job} clash={clash} />
        </span>
        <span className="wk-job__name">{job.customer?.name}</span>
        {job.customer?.area && <span className="wk-job__meta">{job.customer.area}</span>}
      </button>
    </li>
  );
}

export default function WeekView({ days, today, weekend, lanes, jobs, clashes, canEdit, drag, freshId, onOpen, onOpenDay, onStartDrag, onCreate, registerScroller }) {
  const { t, lang } = useI18n();
  const durationLabel = useDurationLabel();
  const jobsCount = useJobsCount();
  const scrollRef = useRef(null);
  useEffect(() => registerScroller?.(scrollRef.current), [registerScroller]);
  // On a narrow screen the week can be wider than the board: bring today into view.
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    const el = sc?.querySelector('.wk__day.is-today');
    if (!el || sc.scrollWidth <= sc.clientWidth) return;
    const box = sc.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const lane = sc.querySelector('.wk__corner')?.offsetWidth || 0;
    const rtl = getComputedStyle(sc).direction === 'rtl';
    const startEdge = rtl ? box.right - lane : box.left + lane;
    if (!rtl && r.right > box.right) sc.scrollLeft += r.right - box.right;
    else if (!rtl && r.left < startEdge) sc.scrollLeft -= startEdge - r.left;
    else if (rtl && r.left < box.left) sc.scrollLeft -= box.left - r.left;
    else if (rtl && r.right > startEdge) sc.scrollLeft += r.right - startEdge;
  }, []);

  const cells = useMemo(() => groupByCell(jobs), [jobs]);
  const perDay = useMemo(() => {
    const map = new Map(days.map((d) => [d, 0]));
    for (const j of jobs) map.set(j.scheduled_on, (map.get(j.scheduled_on) || 0) + 1);
    return map;
  }, [days, jobs]);
  const perLane = useMemo(() => {
    const map = new Map(lanes.map((l) => [l.id, []]));
    for (const j of jobs) map.get(laneOf(j))?.push(j);
    return map;
  }, [lanes, jobs]);
  const target = drag?.target;

  return (
    <div className="wk" style={{ '--days': days.length }}>
      <div className="wk__scroll" ref={scrollRef}>
        <div className="wk__grid" role="grid" aria-label={t('dispatch.view.week')}>
          <div className="wk__corner">{t('dispatch.technicians')}</div>
          {days.map((d) => {
            const off = weekend.includes(dayOfWeek(d));
            const count = perDay.get(d) || 0;
            return (
              <button
                key={d}
                type="button"
                role="columnheader"
                className={`wk__day${d === today ? ' is-today' : ''}${off ? ' is-weekend' : ''}${d < today ? ' is-past' : ''}`}
                onClick={() => onOpenDay(d)}
                title={t('dispatch.openDay')}
              >
                <span className="wk__dow">{formatDateKey(d, lang, { weekday: 'short' })}</span>
                <span className="wk__date num">{formatDateKey(d, lang, { day: 'numeric' })}</span>
                <span className="wk__count num">{count ? jobsCount(count) : off ? t('dispatch.weekend') : '\u00a0'}</span>
              </button>
            );
          })}

          {lanes.map((lane) => {
            const laneJobs = perLane.get(lane.id) || [];
            const booked = bookedMinutes(laneJobs);
            return (
              <div className="wk__row" role="row" key={lane.id}>
                <div className={`wk__lane${lane.staff ? ` tech--${lane.staff.color}` : ''}`} role="rowheader">
                  <TechAvatar staff={lane.staff} size={30} />
                  <span className="wk__lane-text">
                    <span className="wk__lane-name">{lane.staff ? techName(lane.staff, t) : lane.unknown ? '…' : t('dispatch.unassigned')}</span>
                    <span className="wk__lane-meta num">
                      {laneJobs.length ? jobsCount(laneJobs.length) : t('dispatch.free')}
                      {booked > 0 && ` · ${durationLabel(booked)}`}
                    </span>
                  </span>
                </div>
                {days.map((d) => {
                  const list = cells.get(`${lane.id}|${d}`) || [];
                  const over = target?.type === 'cell' && target.lane === lane.id && target.day === d;
                  const off = weekend.includes(dayOfWeek(d));
                  return (
                    <div
                      key={d}
                      role="gridcell"
                      className={`wk__cell${d === today ? ' is-today' : ''}${off ? ' is-weekend' : ''}${over ? ' is-over' : ''}`}
                      data-drop={canEdit ? 'cell' : undefined}
                      data-lane={lane.id}
                      data-day={d}
                    >
                      {list.length > 0 && (
                        <ul className="wk__list">
                          {list.map((j) => (
                            <Chip
                              key={j.id}
                              job={j}
                              lane={lane}
                              clash={clashes.has(j.id)}
                              fresh={freshId === j.id}
                              canEdit={canEdit}
                              ghosted={drag?.job.id === j.id}
                              onOpen={onOpen}
                              onStartDrag={onStartDrag}
                            />
                          ))}
                        </ul>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="wk__add"
                          onClick={() => onCreate({ technicianId: lane.id === 'none' ? '' : lane.id, scheduledOn: d })}
                          aria-label={t('dispatch.addHere', { tech: lane.staff ? lane.staff.name : t('dispatch.unassigned'), day: formatDateKey(d, lang, { weekday: 'long', day: 'numeric', month: 'long' }) })}
                        >
                          <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
