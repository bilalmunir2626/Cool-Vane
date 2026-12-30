// "Turn on notifications" on this phone or computer: used by the pop-up, the list under the bell and Settings.
import { useCallback, useState } from 'react';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { errorKey } from '../../lib/authErrors.js';
import { sendTest } from '../../lib/alertsApi.js';
import { alertDevice, deviceAddress, turnOff, turnOn } from '../../lib/push.js';
import { useAlerts } from '../../lib/useAlerts.js';
import { useToast } from '../ui/index.js';

/** { state, on, ready, busy, start, stop, test }. state: see deviceState in lib/alerts.js. busy: which one is going on. */
export function useDeviceSwitch() {
  const { t, lang } = useI18n();
  const { company, user } = useAuth();
  const toast = useToast();
  const { data, ready, setDevice, reload } = useAlerts();
  const [busy, setBusy] = useState(null);
  const [state, setState] = useState(alertDevice);

  const run = useCallback(
    async (name, work) => {
      setBusy(name);
      try {
        return await work();
      } catch (error) {
        toast.error(t(name === 'test' ? 'alerts.testFailed' : 'alerts.failed'), t(errorKey(error)));
        return 'failed';
      } finally {
        setBusy(null);
        setState(alertDevice());
      }
    },
    [t, toast],
  );

  /** Resolves to on, blocked, closed or failed. */
  const start = () =>
    run('start', async () => {
      const answer = await turnOn({ companyId: company.id, userId: user.id, key: data.key, lang });
      if (answer === 'on') setDevice(true);
      return answer;
    });
  const stop = () =>
    run('stop', async () => {
      await turnOff(user.id);
      setDevice(false);
      toast.success(t('alerts.device.turnedOff'));
    });
  const test = () =>
    run('test', async () => {
      try {
        await sendTest(company.id, await deviceAddress());
        toast.success(t('alerts.device.testSent'), t('alerts.device.testSentText'));
      } catch (error) {
        if (error?.message === 'device_off') reload();
        throw error;
      }
    });
  return { state, on: Boolean(data?.device) && state === 'on', ready: Boolean(data?.key) && ready !== false, busy, start, stop, test };
}
