// Settings > Notifications: this phone or computer on and off, and a switch for every kind. For everyone, each for themselves.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, BellOff, BellRing, CalendarDays, Package, Receipt, Send, UserPlus } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { MORNING_HOURS, switchesFor, toggled } from '../../lib/alerts.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatTime } from '../../lib/dispatch.js';
import { openInstall } from '../../lib/install.js';
import { useAlerts } from '../../lib/useAlerts.js';
import { SwitchRow } from '../../pages/team/TeamBits.jsx';
import { Field } from '../Ui.jsx';
import { Button, Skeleton, useToast } from '../ui/index.js';
import { BlockedHelp, iconOf } from './AlertBits.jsx';
import { useDeviceSwitch } from './useDeviceSwitch.js';

const MORNING_ICONS = { day_jobs: CalendarDays, day_leads: UserPlus, day_invoices: Receipt, day_parts: Package };

/** Are notifications on for this device, and what can the person do about it? */
function ThisDevice() {
  const { t } = useI18n();
  const { isAdmin } = useAuth();
  const { state, on, ready, busy, start, stop, test } = useDeviceSwitch();
  const Icon = on ? BellRing : BellOff;
  let text = 'alerts.device.offText';
  if (on) text = 'alerts.device.onText';
  else if (state === 'never') text = 'alerts.device.never';
  else if (state === 'install') text = 'alerts.device.installFirst';
  else if (!ready) text = isAdmin ? 'alerts.device.notReadyAdmin' : 'alerts.device.notReady';
  const title = t(on ? 'alerts.device.onTitle' : 'alerts.device.offTitle');
  return (
    <div className={`alert-device${on ? ' is-on' : ''}`}>
      <span className="alert-device__icon" aria-hidden="true">
        <Icon size={20} strokeWidth={1.8} />
      </span>
      <div className="alert-device__text">
        <p className="alert-card__title">{title}</p>
        {state === 'blocked' && ready ? <BlockedHelp /> : <p>{t(text)}</p>}
      </div>
      <div className="alert-device__buttons">
        {on && (
          <>
            <Button variant="secondary" size="sm" icon={Send} loading={busy === 'test'} onClick={test}>
              {t('alerts.device.test')}
            </Button>
            <Button variant="ghost" size="sm" loading={busy === 'stop'} onClick={stop}>
              {t('alerts.device.turnOff')}
            </Button>
          </>
        )}
        {!on && state === 'install' && (
          <Button size="sm" onClick={() => openInstall()}>
            {t('install.add')}
          </Button>
        )}
        {!on && ready && (state === 'ready' || state === 'on') && (
          <Button size="sm" icon={Bell} loading={busy === 'start'} onClick={start}>
            {t('alerts.turnOn')}
          </Button>
        )}
      </div>
    </div>
  );
}

export default function AlertSettings() {
  const { t, lang } = useI18n();
  const { access, membership } = useAuth();
  const toast = useToast();
  const { data, missing, setOff, setMorning } = useAlerts();
  const { hash, key: visit } = useLocation();
  const box = useRef(null);
  const wanted = hash === '#notifications';
  const loaded = Boolean(data);

  // From the bell: the page opens at this part. AppShell first puts every page at its top, and the parts above this
  // one get longer while they load, so it stays with it for a moment, until the person scrolls.
  useEffect(() => {
    if (!wanted || !loaded) return undefined;
    const go = () => box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const watcher = new ResizeObserver(go);
    const start = setTimeout(() => {
      go();
      watcher.observe(box.current.parentElement);
    }, 60);
    const end = setTimeout(stop, 4_000);
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    events.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    function stop() {
      clearTimeout(start);
      clearTimeout(end);
      watcher.disconnect();
      events.forEach((name) => window.removeEventListener(name, stop));
    }
    return stop;
  }, [wanted, loaded, visit]);

  if (missing) return null;
  const { own, all, morning } = switchesFor(access, membership.staff_id);
  const { off, morning_at: hour } = data ?? { off: [], morning_at: 7 };
  const save = (work) => work.catch((error) => toast.error(t('toast.saveFailed'), t(errorKey(error))));
  const hints = { soon: 'soon', job_late: 'job_late', day_jobs: access.isTechnician ? 'day_mine' : 'day_jobs' };
  const row = (key, icon) => (
    <SwitchRow
      key={key}
      icon={icon ?? iconOf(key)}
      title={t(`alerts.kinds.${key}`)}
      hint={hints[key] && t(`alerts.hints.${hints[key]}`)}
      checked={!off.includes(key)}
      onChange={() => save(setOff(toggled(off, key)))}
    />
  );
  const group = (title, children) => (
    <fieldset className="alert-group">
      <legend className="alert-group__title">{title}</legend>
      {children}
    </fieldset>
  );

  return (
    <section className="panel alert-settings" id="notifications" ref={box}>
      <div className="panel__head">
        <h2 className="panel__title">{t('alerts.title')}</h2>
      </div>
      {!data ? (
        <div className="alert-settings__wait" aria-hidden="true">
          <Skeleton width="100%" height={72} radius={12} />
          <Skeleton width="100%" height={180} radius={12} />
        </div>
      ) : (
        <>
          <ThisDevice />
          {own.length > 0 && group(t(all.length > 0 ? 'alerts.groups.ownToo' : 'alerts.groups.own'), <div className="team-switches">{own.map((key) => row(key))}</div>)}
          {all.length > 0 && group(t('alerts.groups.all'), <div className="team-switches">{all.map((key) => row(key))}</div>)}
          {group(
            t('alerts.groups.morning'),
            <>
              <p className="field__hint">{t(access.isTechnician ? 'alerts.groups.morningTechnician' : 'alerts.groups.morningText')}</p>
              <div className="team-switches">{morning.map((key) => row(key, MORNING_ICONS[key]))}</div>
              <Field label={t('alerts.hour')} htmlFor="alerts-hour">
                <select id="alerts-hour" className="input alert-hour" value={hour} onChange={(e) => save(setMorning(Number(e.target.value)))} disabled={morning.every((key) => off.includes(key))}>
                  {MORNING_HOURS.map((h) => (
                    <option key={h} value={h}>
                      {formatTime(h * 60, lang)}
                    </option>
                  ))}
                </select>
              </Field>
            </>,
          )}
          <p className="field__hint">{t('alerts.privacy')}</p>
        </>
      )}
    </section>
  );
}
