// The bell at the top: how many notifications are new, and the list of them.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Settings } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { alertPath } from '../../lib/alertText.js';
import { openInstall } from '../../lib/install.js';
import { listenForTaps } from '../../lib/push.js';
import { shortList } from '../../lib/shortList.js';
import { useAlerts } from '../../lib/useAlerts.js';
import { useToday } from '../../lib/useToday.js';
import ShowAll from '../ShowAll.jsx';
import { Button, Drawer, EmptyState } from '../ui/index.js';
import { AlertRow, BlockedHelp } from './AlertBits.jsx';
import { useDeviceSwitch } from './useDeviceSwitch.js';

/** At the top of the list, until notifications are on for this device. Nothing where they are not possible. */
function DeviceCard({ onLeave }) {
  const { t } = useI18n();
  const { state, on, ready, busy, start } = useDeviceSwitch();
  if (on || !ready || state === 'never') return null;
  async function turnOn(e) {
    const panel = e.currentTarget.closest('.sheet__panel');
    await start();
    panel.focus({ preventScroll: true }); // the button is gone now: the keyboard stays in the panel
  }
  return (
    <div className="alert-card">
      <p className="alert-card__title">{t('alerts.device.offTitle')}</p>
      {state === 'blocked' ? <BlockedHelp /> : <p>{t(state === 'install' ? 'alerts.device.installFirst' : 'alerts.device.offText')}</p>}
      {state === 'install' ? (
        <Button
          size="sm"
          onClick={() => {
            onLeave();
            openInstall();
          }}
        >
          {t('install.add')}
        </Button>
      ) : (
        state !== 'blocked' && (
          <Button size="sm" icon={Bell} loading={busy === 'start'} onClick={turnOn}>
            {t('alerts.turnOn')}
          </Button>
        )
      )}
    </div>
  );
}

export default function AlertBell() {
  const { t } = useI18n();
  const { access, timeZone } = useAuth();
  const navigate = useNavigate();
  const { data, missing, reload, seen } = useAlerts({ watch: true });
  const today = useToday(timeZone);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [fresh, setFresh] = useState([]); // stays marked as new while the list is open

  useEffect(() => {
    const onOpen = (path) => {
      setOpen(false);
      navigate(path);
    };
    return listenForTaps({ onOpen, onArrive: reload });
  }, [navigate, reload]);

  // New ones that come in while the list is open count as seen too.
  const unread = data?.unread ?? 0;
  useEffect(() => {
    if (!open || !unread) return;
    setFresh((before) => [...before, ...data.alerts.filter((a) => !a.read).map((a) => a.id)]);
    seen();
  }, [open, unread]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing || !data) return missing ? null : <span className="bell-btn" aria-hidden="true" />;

  function show() {
    setFresh([]);
    setAll(false);
    setOpen(true);
    reload();
  }
  function openAlert(alert) {
    setOpen(false);
    navigate(alertPath(alert, access.isTechnician));
  }
  const { alerts } = data;
  return (
    <>
      <button type="button" className="icon-btn bell-btn" onClick={show} aria-haspopup="dialog" aria-expanded={open} aria-label={unread ? t('alerts.bellNew', { count: unread }) : t('alerts.title')}>
        <Bell size={21} strokeWidth={1.8} aria-hidden="true" />
        {unread > 0 && (
          <span className="bell-btn__count num" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={t('alerts.title')}
        footer={
          <Button
            variant="secondary"
            icon={Settings}
            onClick={() => {
              setOpen(false);
              navigate('/settings#notifications');
            }}
          >
            {t('alerts.settings')}
          </Button>
        }
      >
        <div className="alert-list">
          <DeviceCard onLeave={() => setOpen(false)} />
          {alerts.length === 0 ? (
            <EmptyState compact icon={Bell} title={t('alerts.emptyTitle')} text={t(access.isTechnician ? 'alerts.emptyTechnician' : 'alerts.emptyText')} />
          ) : (
            <>
              <ul className="alert-rows">
                {(all ? alerts : shortList(alerts)).map((a) => (
                  <AlertRow key={a.id} alert={a} fresh={fresh.includes(a.id)} today={today} timeZone={timeZone} onOpen={openAlert} />
                ))}
              </ul>
              <ShowAll total={alerts.length} open={all} onChange={setAll} />
            </>
          )}
        </div>
      </Drawer>
    </>
  );
}
