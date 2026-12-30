// Phones and tablets, after signing in: "Turn on notifications". It comes after "Add to home screen", waits until the
// person is not busy, and "Not now" is a no for 3 days. The phone itself then asks "Allow?".
import { useEffect, useId, useRef, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { BRAND } from '../../config.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { alertText } from '../../lib/alertText.js';
import { shouldAskAlerts } from '../../lib/alerts.js';
import { isBusy } from '../../lib/busy.js';
import { installState, isHomeScreenApp, lastAnswer, shouldAsk, thisDevice } from '../../lib/install.js';
import { alertDevice, lastAlertAnswer, rememberAlertAnswer } from '../../lib/push.js';
import { addDays } from '../../lib/time.js';
import { useAlerts } from '../../lib/useAlerts.js';
import { useToday } from '../../lib/useToday.js';
import { Button, Modal } from '../ui/index.js';
import { AlertIcon, BlockedHelp } from './AlertBits.jsx';
import { useDeviceSwitch } from './useDeviceSwitch.js';

const LOOK_EVERY = 600;
const CALM = 2_400; // nothing open and nobody typing for this long

/** Two notifications as they will look on this phone. */
function Preview({ technician }) {
  const { t, lang } = useI18n();
  const { timeZone } = useAuth();
  const day = addDays(useToday(timeZone), 1);
  const customer = t('alerts.ask.customer');
  const area = t('alerts.ask.area');
  const examples = technician
    ? [
        { kind: 'job_new', data: { number: 128, customer, area, day, time: '09:00' } },
        { kind: 'my_day', data: { jobs: 3, day, time: '09:00', customer, area } },
      ]
    : [
        { kind: 'job_done', data: { number: 128, customer, area, who: t('alerts.ask.technician') } },
        { kind: 'job_late', data: { number: 131, customer, time: '14:00', who: t('alerts.ask.technician') } },
      ];
  return (
    <div className="alert-ask__preview" aria-hidden="true">
      {examples.map((example) => {
        const { title, text } = alertText(example, lang);
        return (
          <div className="alert-ask__note" key={example.kind}>
            <AlertIcon kind={example.kind} />
            <span className="alert-row__text">
              <span className="alert-row__title">{title}</span>
              <span className="alert-row__more">{text}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function AlertPrompt() {
  const { t } = useI18n();
  const { user, access } = useAuth();
  const { data } = useAlerts();
  const { state, ready, busy, start } = useDeviceSwitch();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('ask'); // ask, on or blocked
  const known = Boolean(data) && ready;
  const device = Boolean(data?.device);

  useEffect(() => {
    if (!known || device || open) return undefined;
    const { system } = thisDevice();
    const wanted = () => {
      const now = Date.now();
      const homeScreen = isHomeScreenApp();
      const install = lastAnswer();
      // "Add to home screen" is due as well: that one first.
      const settled = !homeScreen && install && !shouldAsk(install, now, Boolean(installState().offer)) ? install.at : null;
      return shouldAskAlerts({ record: lastAlertAnswer(user.id), now, state: alertDevice(), device, computer: system === 'computer', homeScreen, installAt: settled });
    };
    let calm = 0;
    // A page can stay open for days, so this keeps looking. It costs nothing: usually it stops at the first question.
    const timer = setInterval(() => {
      if (!wanted()) return;
      calm = isBusy() ? 0 : calm + LOOK_EVERY;
      if (calm < CALM) return;
      setView('ask');
      setOpen(true);
    }, LOOK_EVERY);
    return () => clearInterval(timer);
  }, [known, device, open, user.id]);

  function close() {
    if (view === 'ask') rememberAlertAnswer(user.id, false);
    setOpen(false);
  }
  const closeRef = useRef(close);
  closeRef.current = close;
  // The back button of an Android phone closes this, instead of leaving the page.
  useEffect(() => {
    if (!open || !('CloseWatcher' in window)) return undefined;
    const watcher = new window.CloseWatcher();
    watcher.onclose = () => closeRef.current();
    return () => {
      watcher.onclose = null;
      watcher.destroy();
    };
  }, [open]);

  async function ask() {
    const answer = await start();
    if (answer === 'on' || answer === 'blocked') setView(answer);
    else if (answer === 'closed') setOpen(false);
  }

  if (state === 'never' || state === 'install') return null;
  return (
    <Modal open={open} onClose={close} dismissable={busy !== 'start'} size="sm" className="sheet--install sheet--alerts" labelledBy={titleId}>
      <div className="install__view alert-ask" key={view}>
        {view === 'ask' ? (
          <Preview technician={access.isTechnician} />
        ) : (
          <span className={`alert-ask__icon alert-ask__icon--${view}`} aria-hidden="true">
            {view === 'on' ? <Check size={34} strokeWidth={2.6} /> : <BellRing size={32} strokeWidth={1.8} />}
          </span>
        )}
        <h2 className="install__title" id={titleId} tabIndex={-1} data-autofocus>
          {t({ ask: 'alerts.ask.title', on: 'alerts.ask.onTitle', blocked: 'alerts.ask.blockedTitle' }[view])}
        </h2>
        {view === 'blocked' ? (
          <BlockedHelp />
        ) : (
          <p className="install__text">{t(view === 'on' ? 'alerts.ask.onText' : access.isTechnician ? 'alerts.ask.textTechnician' : 'alerts.ask.text', { app: BRAND.name })}</p>
        )}
        <div className="install__buttons">
          {view === 'ask' ? (
            <>
              <Button size="lg" block icon={BellRing} loading={busy === 'start'} onClick={ask}>
                {t('alerts.turnOn')}
              </Button>
              <Button variant="ghost" size="lg" block onClick={close} disabled={busy === 'start'}>
                {t('install.notNow')}
              </Button>
            </>
          ) : (
            <Button size="lg" block onClick={close}>
              {t('install.ok')}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
