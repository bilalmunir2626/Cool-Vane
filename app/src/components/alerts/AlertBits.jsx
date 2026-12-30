// Small parts of the notifications: the picture of each kind, one line of the list, and how to allow them in the phone.
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { CalendarClock, CalendarPlus, CalendarX2, CheckCheck, Clock, Play, Sunrise, TriangleAlert, UserRoundX } from 'lucide-react';
import { BRAND } from '../../config.js';
import { alertText } from '../../lib/alertText.js';
import { isHomeScreenApp, thisDevice } from '../../lib/install.js';
import { formatMoment, toDateKey } from '../../lib/time.js';
import { dayLabel } from '../../pages/jobs/JobBits.jsx';

const LOOK = {
  job_new: [CalendarPlus, 'blue'],
  job_moved: [CalendarClock, 'amber'],
  job_off: [CalendarX2, 'red'],
  soon: [Clock, 'blue'],
  job_started: [Play, 'amber'],
  job_done: [CheckCheck, 'green'],
  job_late: [TriangleAlert, 'red'],
  job_open: [UserRoundX, 'amber'],
  my_day: [Sunrise, 'blue'],
  day: [Sunrise, 'blue'],
};
export const iconOf = (kind) => (LOOK[kind] ?? LOOK.job_new)[0];

export function AlertIcon({ kind }) {
  const [Icon, tone] = LOOK[kind] ?? LOOK.job_new;
  return (
    <span className={`alert-icon alert-icon--${tone}`} aria-hidden="true">
      <Icon size={18} strokeWidth={1.9} />
    </span>
  );
}

/** One notification in the list. A tap opens the job. fresh: not seen before the list was opened. */
export function AlertRow({ alert, fresh, today, timeZone, onOpen }) {
  const { t, lang } = useI18n();
  const { title, text } = alertText(alert, lang, { today, app: BRAND.name });
  const day = toDateKey(new Date(alert.at), timeZone);
  const time = formatMoment(alert.at, timeZone, lang);
  return (
    <li>
      <button type="button" className={`alert-row${fresh ? ' is-fresh' : ''}`} onClick={() => onOpen(alert)}>
        <AlertIcon kind={alert.kind} />
        <span className="alert-row__text">
          <span className="alert-row__title">
            {fresh && <span className="sr-only">{t('alerts.new')} </span>}
            {title}
          </span>
          {text && <span className="alert-row__more">{text}</span>}
          <span className="alert-row__time num">{day === today ? time : t('jobs.dayAtTime', { day: dayLabel(day, lang, today, t), time })}</span>
        </span>
      </button>
    </li>
  );
}

/** The person said "Don't allow" before. Only they can change that, in the settings of the phone or the browser. */
export function BlockedHelp() {
  const { t } = useI18n();
  const { system } = thisDevice();
  const where = system === 'iphone' || system === 'ipad' ? 'apple' : system === 'android' ? (isHomeScreenApp() ? 'androidApp' : 'android') : 'computer';
  return <p className="alert-help">{t(`alerts.blocked.${where}`, { app: BRAND.name })}</p>;
}
