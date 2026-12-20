// Day view: one column per technician, one row per hour.
// Drag a job to move it (time and technician), drag its bottom edge to change how long it takes,
// click an empty slot to book a new job there.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import {
  DAY_MINUTES,
  DEFAULT_DURATION,
  MIN_DURATION,
  SNAP,
  bookedMinutes,
  canMove,
  formatTime,
  formatTimeRange,
  hoursRange,
  jobInterval,
  laneOf,
  layoutDay,
  snapMinutes,
  sortByTime,
} from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { JobFlags, TechAvatar, techName, useDurationLabel, useJobLabel, useJobsCount } from './DispatchBits.jsx';

export const HOUR_PX = 64;
export const PX_PER_MIN = HOUR_PX / 60;

function LaneHead({ lane, jobs }) {
  const { t } = useI18n();
  const durationLabel = useDurationLabel();
  const jobsCount = useJobsCount();
  const booked = bookedMinutes(jobs);
  return (
    <div className={`dv__head${lane.staff ? ` tech--${lane.staff.color}` : ''}`} role="columnheader">
      <TechAvatar staff={lane.staff} size={30} />
      <span className="dv__head-text">
        <span className="dv__head-name">{lane.staff ? techName(lane.staff, t) : lane.unknown ? '…' : t('dispatch.unassigned')}</span>
        <span className="dv__head-meta num">
          {jobs.length ? jobsCount(jobs.length) : t('dispatch.free')}
          {booked > 0 && ` · ${durationLabel(booked)}`}
        </span>
      </span>
    </div>
  );
}

function Block({ job, lane, place, range, clash, fresh, canEdit, ghosted, onOpen, onStartDrag, onStartResize, resizing }) {
  const { lang } = useI18n();
  const options = useCompanyOptions();
  const jobLabel = useJobLabel();
  const iv = jobInterval(job);
  const end = resizing ? iv.start + resizing : iv.end;
  const top = (Math.max(iv.start, range.from) - range.from) * PX_PER_MIN;
  const height = Math.max(22, (Math.min(end, range.to) - Math.max(iv.start, range.from)) * PX_PER_MIN - 2);
  const movable = canEdit && canMove(job);
  const size = height < 30 ? ' is-tiny' : height < 46 ? ' is-short' : '';
  const meta = [job.customer?.area, job.service && options.label('service', job.service)].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className={`dv-job status--${job.status}${lane.staff ? ` tech--${lane.staff.color}` : ''}${size}${clash ? ' has-clash' : ''}${fresh ? ' is-fresh' : ''}${ghosted ? ' is-ghosted' : ''}${movable ? ' is-movable' : ''}${resizing ? ' is-resizing' : ''}`}
      style={{
        top,
        height,
        insetInlineStart: `calc(${(place.col / place.cols) * 100}% + 3px)`,
        width: `calc(${100 / place.cols}% - 6px)`,
      }}
      onClick={() => onOpen(job)}
      onPointerDown={movable ? (e) => onStartDrag(e, job, { grabMin: (e.clientY - e.currentTarget.getBoundingClientRect().top) / PX_PER_MIN }) : undefined}
      aria-label={jobLabel(job, lane.staff)}
      data-job={job.id}
    >
      <span className="dv-job__time num">
        <bdi>{place.cols > 1 && !resizing ? formatTime(iv.start, lang) : formatTimeRange(iv.start, end - iv.start, lang)}</bdi>
        <JobFlags job={job} clash={clash} />
      </span>
      <span className="dv-job__name">
        <bdi className="dv-job__num num">{jobNumber(job.number)}</bdi> {job.customer?.name}
      </span>
      {meta && <span className="dv-job__meta">{meta}</span>}
      {movable && (
        <span
          className="dv-job__resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartResize(e, job);
          }}
          onClick={(e) => e.stopPropagation()}
          aria-hidden="true"
        />
      )}
    </button>
  );
}

/** Where a dragged job would land (follows the pointer in 15-minute steps). */
function Preview({ job, start, range, staff }) {
  const { lang } = useI18n();
  const duration = job.duration_min || DEFAULT_DURATION;
  const top = (start - range.from) * PX_PER_MIN;
  const height = Math.max(22, Math.min(duration, range.to - start) * PX_PER_MIN - 2);
  return (
    <div className={`dv-job dv-job--preview${staff ? ` tech--${staff.color}` : ''}${height < 46 ? ' is-short' : ''}`} style={{ top, height }} aria-hidden="true">
      <span className="dv-job__time num">
        <bdi>{formatTimeRange(start, duration, lang)}</bdi>
      </span>
      <span className="dv-job__name">
        <bdi className="dv-job__num num">{jobNumber(job.number)}</bdi> {job.customer?.name}
      </span>
    </div>
  );
}

export default function DayView({ day, today, lanes, jobs, clashes, now, canEdit, drag, freshId, onOpen, onStartDrag, onResize, onCreate, registerScroller }) {
  const { t, lang } = useI18n();
  const scrollRef = useRef(null);
  const [hover, setHover] = useState(null); // { lane, start } for "+ new job here"
  const [resize, setResize] = useState(null); // { id, duration }

  const byLane = useMemo(() => {
    const map = new Map(lanes.map((l) => [l.id, []]));
    for (const j of jobs) map.get(laneOf(j))?.push(j);
    return map;
  }, [lanes, jobs]);
  const layouts = useMemo(() => {
    const map = new Map();
    for (const [id, list] of byLane) map.set(id, layoutDay(list));
    return map;
  }, [byLane]);
  const range = useMemo(() => hoursRange(jobs), [jobs]);
  const hours = [];
  for (let m = range.from; m < range.to; m += 60) hours.push(m);
  const height = (range.to - range.from) * PX_PER_MIN;
  const isToday = day === today;
  const showNow = isToday && now >= range.from && now <= range.to;

  useEffect(() => registerScroller?.(scrollRef.current), [registerScroller]);

  // Open at the current time today, otherwise at the first job (or 8 AM).
  const scrolledFor = useRef(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || scrolledFor.current === day) return;
    scrolledFor.current = day;
    const first = sortByTime(jobs).map(jobInterval).find(Boolean);
    const target = isToday ? now - 60 : first ? first.start - 30 : 8 * 60;
    el.scrollTop = Math.max(0, (Math.max(target, range.from) - range.from) * PX_PER_MIN);
  }, [day, jobs, isToday, now, range.from]);

  function startResize(e, job) {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    e.preventDefault();
    const iv = jobInterval(job);
    const y0 = e.clientY;
    const base = iv.end - iv.start;
    let duration = base;
    setResize({ id: job.id, duration });
    document.documentElement.classList.add('is-resizing-job');
    const move = (ev) => {
      const next = Math.min(DAY_MINUTES - iv.start, Math.max(MIN_DURATION, snapMinutes(base + (ev.clientY - y0) / PX_PER_MIN, SNAP)));
      if (next !== duration) {
        duration = next;
        setResize({ id: job.id, duration });
      }
    };
    const stop = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', cancel);
      document.documentElement.classList.remove('is-resizing-job');
      setResize(null);
      // The click that ends a resize must not open the job.
      const swallow = (c) => {
        c.stopPropagation();
        c.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (ev && duration !== base) onResize(job, duration);
    };
    const cancel = () => stop(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', cancel);
  }

  function slotAt(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = range.from + (e.clientY - rect.top) / PX_PER_MIN;
    const start = Math.floor(raw / 30) * 30;
    return Math.min(Math.max(start, range.from), range.to - 30);
  }

  const dragTarget = drag?.target;
  const dragging = Boolean(drag);

  return (
    <div className="dv" style={{ '--lanes': lanes.length }}>
      <div className="dv__scroll" ref={scrollRef}>
        <div className="dv__grid" role="grid" aria-label={t('dispatch.view.day')}>
          <div className="dv__corner" aria-hidden="true" />
          {lanes.map((lane) => (
            <LaneHead key={lane.id} lane={lane} jobs={byLane.get(lane.id) || []} />
          ))}

          <div className="dv__gutter dv__gutter--any">{t('dispatch.anyTime')}</div>
          {lanes.map((lane) => {
            const untimed = sortByTime((byLane.get(lane.id) || []).filter((j) => !jobInterval(j)));
            const over = dragTarget?.type === 'anytime' && dragTarget.lane === lane.id;
            return (
              <div key={lane.id} className={`dv__any${over ? ' is-over' : ''}`} data-drop={canEdit ? 'anytime' : undefined} data-lane={lane.id} data-day={day}>
                {untimed.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    className={`any-job status--${j.status}${lane.staff ? ` tech--${lane.staff.color}` : ''}${drag?.job.id === j.id ? ' is-ghosted' : ''}${freshId === j.id ? ' is-fresh' : ''}`}
                    onClick={() => onOpen(j)}
                    onPointerDown={canEdit && canMove(j) ? (e) => onStartDrag(e, j, { grabMin: 15 }) : undefined}
                    data-job={j.id}
                  >
                    <bdi className="num">{jobNumber(j.number)}</bdi>
                    <span className="any-job__name">{j.customer?.name}</span>
                    <JobFlags job={j} />
                  </button>
                ))}
              </div>
            );
          })}

          <div className="dv__gutter" style={{ height }} aria-hidden="true">
            {hours.map((m) => (
              <span key={m} className="dv__hour num" style={{ top: (m - range.from) * PX_PER_MIN }}>
                {m === range.from ? '' : formatTime(m, lang, { compact: true })}
              </span>
            ))}
            {showNow && (
              <span className="dv__now-label num" style={{ top: (now - range.from) * PX_PER_MIN }}>
                {formatTime(now, lang)}
              </span>
            )}
          </div>
          {lanes.map((lane) => {
            const list = (byLane.get(lane.id) || []).filter((j) => jobInterval(j));
            const layout = layouts.get(lane.id);
            const preview = dragTarget?.type === 'time' && dragTarget.lane === lane.id && dragTarget.day === day ? dragTarget : null;
            const hoverHere = !dragging && !resize && hover?.lane === lane.id ? hover : null;
            return (
              <div
                key={lane.id}
                className={`dv__lane${preview ? ' is-over' : ''}${canEdit ? ' is-editable' : ''}`}
                style={{ height }}
                data-drop={canEdit ? 'time' : undefined}
                data-lane={lane.id}
                data-day={day}
                data-from={range.from}
                data-to={range.to}
                onPointerMove={
                  canEdit
                    ? (e) => {
                        if (e.pointerType === 'touch' || e.target !== e.currentTarget) {
                          if (hover) setHover(null);
                          return;
                        }
                        const start = slotAt(e);
                        if (hover?.lane !== lane.id || hover.start !== start) setHover({ lane: lane.id, start });
                      }
                    : undefined
                }
                onPointerLeave={() => hover && setHover(null)}
                onClick={
                  canEdit
                    ? (e) => {
                        if (e.target !== e.currentTarget) return;
                        onCreate({ technicianId: lane.id === 'none' ? '' : lane.id, scheduledOn: day, startTime: slotAt(e) });
                      }
                    : undefined
                }
              >
                {list.map((j) => (
                  <Block
                    key={j.id}
                    job={j}
                    lane={lane}
                    place={layout.get(j.id) || { col: 0, cols: 1 }}
                    range={range}
                    clash={clashes.has(j.id)}
                    fresh={freshId === j.id}
                    canEdit={canEdit}
                    ghosted={drag?.job.id === j.id}
                    resizing={resize?.id === j.id ? resize.duration : null}
                    onOpen={onOpen}
                    onStartDrag={onStartDrag}
                    onStartResize={startResize}
                  />
                ))}
                {preview && <Preview job={drag.job} start={preview.start} range={range} staff={lane.staff} />}
                {hoverHere && (
                  <span className="dv__slot" style={{ top: (hoverHere.start - range.from) * PX_PER_MIN, height: 30 * PX_PER_MIN - 2 }} aria-hidden="true">
                    <Plus size={14} strokeWidth={2.4} />
                    <span className="num">{formatTime(hoverHere.start, lang)}</span>
                  </span>
                )}
                {showNow && <span className="dv__now" style={{ top: (now - range.from) * PX_PER_MIN }} aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
