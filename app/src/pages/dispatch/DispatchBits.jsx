// Small pieces used by every part of the dispatch calendar.
import { useCallback } from 'react';
import { AlertTriangle, Check, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { formatTime, formatTimeRange, jobInterval, splitDuration } from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { initials, takesJobs } from '../../lib/staff.js';
import { formatDateKey } from '../../lib/time.js';

/** "1 h 30 min" in the user's language. */
export function useDurationLabel() {
  const { t } = useI18n();
  return useCallback(
    (minutes) => {
      const { hours, minutes: m } = splitDuration(minutes);
      if (hours && m) return t('dispatch.duration.hm', { h: hours, m });
      if (hours) return t('dispatch.duration.h', { h: hours });
      return t('dispatch.duration.m', { m });
    },
    [t],
  );
}

const pluralRules = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** "1 job", "5 jobs" / "مهمة واحدة", "مهمتان", "5 مهام", "11 مهمة" (Arabic has six plural forms). */
export function useJobsCount() {
  const { t, lang } = useI18n();
  return useCallback((count) => t(`dispatch.jobs.${(pluralRules[lang] || pluralRules.en).select(count)}`, { count }), [t, lang]);
}

/** "9:30 AM – 11:00 AM", or "Any time" for a job with no time. */
export function useTimeLabel() {
  const { t, lang } = useI18n();
  return useCallback(
    (job) => {
      const iv = jobInterval(job);
      if (!iv) return t('dispatch.anyTime');
      return formatTimeRange(iv.start, iv.end - iv.start, lang);
    },
    [t, lang],
  );
}

/** Round badge with the technician's initials in their colour. */
export function TechAvatar({ staff, size = 28 }) {
  if (!staff) {
    return (
      <span className="tech-avatar tech-avatar--none" style={{ width: size, height: size }} aria-hidden="true">
        <UserRound size={Math.round(size * 0.55)} strokeWidth={1.9} />
      </span>
    );
  }
  return (
    <span className={`tech-avatar tech--${staff.color}`} style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)) }} aria-hidden="true">
      {initials(staff.name)}
    </span>
  );
}

/** The technician's name, or "Not assigned". */
export function techName(staff, t) {
  if (!staff) return t('dispatch.unassigned');
  return takesJobs(staff) ? staff.name : t('dispatch.inactiveName', { name: staff.name });
}

/** Small icons on a job: Done, or clashing with another job. */
export function JobFlags({ job, clash }) {
  const { t } = useI18n();
  return (
    <>
      {job.status === 'completed' && (
        <span className="job-flag job-flag--done" title={t('jobStatuses.completed')}>
          <Check size={12} strokeWidth={3} aria-hidden="true" />
          <span className="sr-only">{t('jobStatuses.completed')}</span>
        </span>
      )}
      {job.status === 'in_progress' && (
        <span className="job-flag job-flag--live" title={t('jobStatuses.in_progress')}>
          <span className="sr-only">{t('jobStatuses.in_progress')}</span>
        </span>
      )}
      {clash && (
        <span className="job-flag job-flag--clash" title={t('dispatch.clash')}>
          <AlertTriangle size={12} strokeWidth={2.4} aria-hidden="true" />
          <span className="sr-only">{t('dispatch.clash')}</span>
        </span>
      )}
    </>
  );
}

/** A short, readable description of a job for screen readers and tooltips. */
export function useJobLabel() {
  const { t } = useI18n();
  const timeLabel = useTimeLabel();
  return useCallback(
    (job, staff) =>
      [jobNumber(job.number), job.customer?.name, timeLabel(job), techName(staff, t), t(`jobStatuses.${job.status}`)].filter(Boolean).join(' · '),
    [t, timeLabel],
  );
}

/** "Sat 19 Dec" style label. */
export function dayShort(key, lang) {
  return formatDateKey(key, lang, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Saturday, 19 December 2026" */
export function dayLong(key, lang) {
  return formatDateKey(key, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** "14 – 20 Dec 2026", "28 Dec 2026 – 3 Jan 2027" */
export function weekLabel(days, lang) {
  const first = days[0];
  const last = days[days.length - 1];
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  const sameMonth = sameYear && first.slice(5, 7) === last.slice(5, 7);
  const a = formatDateKey(first, lang, sameMonth ? { day: 'numeric' } : sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const b = formatDateKey(last, lang, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${a} – ${b}`;
}

export { formatTime };
