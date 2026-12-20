// When and who: day, technician, start time and how long. Used in the job form and in "Reschedule".
// value: { scheduledOn, technicianId, startTime, duration } — startTime is minutes (570 = 9:30) or ''.
import { useId } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { durationChoices, formatTime, formatTimeRange, jobInterval, timeChoices } from '../lib/dispatch.js';
import { jobNumber } from '../lib/jobs.js';
import { addDays } from '../lib/time.js';
import { TechAvatar, useDurationLabel } from '../pages/dispatch/DispatchBits.jsx';
import '../styles/dispatch.css';

const TIMES = timeChoices();
const DURATIONS = durationChoices();

export default function ScheduleFields({ value, onChange, errors = {}, today, staff, clashes = [], allowNoDate = true, staffHint = null }) {
  const { t, lang } = useI18n();
  const id = useId();
  const durationLabel = useDurationLabel();
  const err = (key) => errors[key] && t(errors[key]);

  const dayChips = [
    { key: 'today', date: today },
    { key: 'tomorrow', date: addDays(today, 1) },
  ];
  // The saved length is always in the list, even if it is not one of the usual choices.
  const durations = DURATIONS.includes(Number(value.duration)) ? DURATIONS : [...DURATIONS, Number(value.duration)].sort((a, b) => a - b);
  const times = value.startTime === '' || TIMES.includes(Number(value.startTime)) ? TIMES : [...TIMES, Number(value.startTime)].sort((a, b) => a - b);
  const hasDay = Boolean(value.scheduledOn);
  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;

  return (
    <div className="schedule-fields">
      <div className={`field${errors.scheduledOn ? ' field--error' : ''}`}>
        <div className="field__top">
          <label className="field__label" htmlFor={`${id}-day`}>
            {t('jobs.form.scheduledOn')}
          </label>
          {allowNoDate && optional}
        </div>
        <div className="chips" role="group" aria-label={t('jobs.form.scheduledOn')}>
          {dayChips.map((d) => (
            <button key={d.key} type="button" className={`chip${value.scheduledOn === d.date ? ' is-on' : ''}`} aria-pressed={value.scheduledOn === d.date} onClick={() => onChange({ scheduledOn: d.date })}>
              <span>{t(`jobs.day.${d.key}`)}</span>
            </button>
          ))}
          {allowNoDate && (
            <button type="button" className={`chip${!value.scheduledOn ? ' is-on' : ''}`} aria-pressed={!value.scheduledOn} onClick={() => onChange({ scheduledOn: '', startTime: '' })}>
              <span>{t('jobs.noDate')}</span>
            </button>
          )}
        </div>
        <input
          id={`${id}-day`}
          className="input input--date"
          type="date"
          value={value.scheduledOn}
          onChange={(e) => onChange(e.target.value ? { scheduledOn: e.target.value } : allowNoDate ? { scheduledOn: '', startTime: '' } : {})}
        />
        {errors.scheduledOn && <p className="field__error">{err('scheduledOn')}</p>}
      </div>

      <div className={`field${errors.technicianId ? ' field--error' : ''}`}>
        <div className="field__top">
          <span className="field__label" id={`${id}-tech`}>
            {t('dispatch.technician')}
          </span>
          {optional}
        </div>
        <div className="chips" role="radiogroup" aria-labelledby={`${id}-tech`}>
          <button type="button" role="radio" aria-checked={!value.technicianId} className={`chip chip--tech${!value.technicianId ? ' is-on' : ''}`} onClick={() => onChange({ technicianId: '' })}>
            <TechAvatar staff={null} size={22} />
            <span>{t('dispatch.unassigned')}</span>
          </button>
          {staff.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={value.technicianId === s.id}
              className={`chip chip--tech${value.technicianId === s.id ? ' is-on' : ''}`}
              onClick={() => onChange({ technicianId: s.id })}
            >
              <TechAvatar staff={s} size={22} />
              <span>{s.active ? s.name : t('dispatch.inactiveName', { name: s.name })}</span>
            </button>
          ))}
        </div>
        {errors.technicianId ? <p className="field__error">{err('technicianId')}</p> : staffHint ? <p className="field__hint">{staffHint}</p> : null}
      </div>

      <div className="schedule-fields__row">
        <div className={`field${errors.startTime ? ' field--error' : ''}`}>
          <label className="field__label" htmlFor={`${id}-time`}>
            {t('dispatch.startTime')}
          </label>
          <select
            id={`${id}-time`}
            className="input num"
            value={hasDay ? String(value.startTime) : ''}
            disabled={!hasDay}
            onChange={(e) => onChange({ startTime: e.target.value === '' ? '' : Number(e.target.value) })}
          >
            <option value="">{t('dispatch.anyTime')}</option>
            {times.map((m) => (
              <option key={m} value={m}>
                {formatTime(m, lang)}
              </option>
            ))}
          </select>
          {errors.startTime ? <p className="field__error">{err('startTime')}</p> : !hasDay ? <p className="field__hint">{t('dispatch.timeNeedsDay')}</p> : null}
        </div>
        <div className={`field${errors.duration ? ' field--error' : ''}`}>
          <label className="field__label" htmlFor={`${id}-dur`}>
            {t('dispatch.duration.label')}
          </label>
          <select id={`${id}-dur`} className="input" value={String(value.duration)} onChange={(e) => onChange({ duration: Number(e.target.value) })}>
            {durations.map((m) => (
              <option key={m} value={m}>
                {durationLabel(m)}
              </option>
            ))}
          </select>
          {errors.duration ? (
            <p className="field__error">{err('duration')}</p>
          ) : hasDay && value.startTime !== '' ? (
            <p className="field__hint num">{t('dispatch.endsAt', { time: formatTime(Number(value.startTime) + Number(value.duration), lang) })}</p>
          ) : null}
        </div>
      </div>

      {clashes.length > 0 && (
        <div className="clash-note fade-in" role="status">
          <AlertTriangle size={17} strokeWidth={2} aria-hidden="true" />
          <div>
            <p className="clash-note__title">{t('dispatch.clashTitle')}</p>
            <ul className="clash-note__list">
              {clashes.slice(0, 3).map((j) => {
                const iv = jobInterval(j);
                return (
                  <li key={j.id}>
                    <bdi className="num">{jobNumber(j.number)}</bdi> · {j.customer?.name} · <bdi className="num">{formatTimeRange(iv.start, iv.end - iv.start, lang)}</bdi>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
