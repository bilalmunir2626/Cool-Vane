// The notifications of the signed-in person. They stay in memory while the app is open and are read again every minute,
// and at once when one arrives on this device.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { fetchAlerts, functionKey, markSeen, saveMorning, saveSwitches } from './alertsApi.js';
import { personalMap } from './memory.js';
import { deviceAddress, keepOn, showCount } from './push.js';

const EVERY = 60_000;
const PAUSE = 10_000;
const stores = personalMap(); // company id -> store

function storeFor(companyId) {
  if (!stores.has(companyId)) {
    // data: null while loading. missing: the database doesn't know notifications yet (SQL file 15).
    // ready: null = not known yet, false = the function "alerts" can't be reached.
    stores.set(companyId, { state: { data: null, missing: false, ready: null }, listeners: new Set(), loading: null, askedAt: 0, keptFor: null, seenUpTo: 0, savedAt: 0, saving: Promise.resolve() });
  }
  return stores.get(companyId);
}
function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}
const change = (store, patch) => store.state.data && setState(store, { data: { ...store.state.data, ...patch } });

/** What was read or switched here while an answer was on its way counts, not the older answer. */
function withOwnChanges(store, data, asked) {
  const alerts = data.alerts.map((a) => (a.id <= store.seenUpTo ? { ...a, read: true } : a));
  const newer = data.alerts.filter((a) => !a.read && a.id <= store.seenUpTo).length;
  const { off, morning_at: hour } = store.state.data ?? data;
  return { ...data, alerts, unread: Math.max(0, data.unread - newer), ...(store.savedAt >= asked ? { off, morning_at: hour } : null) };
}

async function read(store, companyId) {
  const asked = Date.now();
  store.askedAt = asked;
  try {
    const data = withOwnChanges(store, await fetchAlerts(companyId, await deviceAddress()), asked);
    if (data.key) store.state.ready = true;
    else if (store.state.ready === null) {
      // The function makes its keys the first time someone asks for them.
      try {
        data.key = await functionKey();
        store.state.ready = true;
      } catch {
        store.state.ready = false;
      }
    }
    setState(store, { data, missing: false });
    showCount(data.unread);
  } catch (error) {
    // The app was updated before the database: no bell, and everything else works.
    if (error?.code === 'PGRST202' || error?.code === '42883') setState(store, { missing: true });
  }
}
function load(store, companyId) {
  store.loading ??= read(store, companyId).finally(() => {
    store.loading = null;
  });
  return store.loading;
}

/** { data, missing, ready, reload, seen, setOff, setMorning }. Without `watch` it only shows what is there already. */
export function useAlerts({ watch = false } = {}) {
  const { company, user } = useAuth();
  const { lang } = useI18n();
  const companyId = company.id;
  const store = storeFor(companyId);
  const state = useSyncExternalStore(
    useCallback(
      (fn) => {
        store.listeners.add(fn);
        return () => store.listeners.delete(fn);
      },
      [store],
    ),
    () => store.state,
  );

  useEffect(() => {
    if (!watch) return undefined;
    load(store, companyId);
    const check = () => {
      if (document.visibilityState === 'visible' && !store.state.missing && Date.now() - store.askedAt >= PAUSE) load(store, companyId);
    };
    const timer = setInterval(check, EVERY);
    const events = [[document, 'visibilitychange'], [window, 'focus'], [window, 'online']];
    events.forEach(([on, name]) => on.addEventListener(name, check));
    return () => {
      clearInterval(timer);
      events.forEach(([on, name]) => on.removeEventListener(name, check));
    };
  }, [watch, store, companyId]);

  // This device keeps its place in the database, with the language of the app.
  const key = state.data?.key;
  useEffect(() => {
    const now = `${user.id} ${lang}`;
    if (!watch || !key || store.keptFor === now) return;
    store.keptFor = now;
    keepOn({ companyId, userId: user.id, key, lang })
      .then((kept) => kept && change(store, { device: true }))
      .catch(() => {});
  }, [watch, key, user.id, lang, companyId, store]);

  const reload = useCallback(() => load(store, companyId), [store, companyId]);
  const seen = useCallback(() => {
    const { data } = store.state;
    if (!data?.unread || !data.alerts.length) return;
    store.seenUpTo = data.alerts[0].id;
    change(store, { unread: 0, alerts: data.alerts.map((a) => ({ ...a, read: true })) });
    showCount(0);
    markSeen(companyId, data.alerts[0].id).catch(() => load(store, companyId));
  }, [store, companyId]);

  // A switch moves at once. When it can't be saved it goes back, and the caller tells the person.
  const save = useCallback(
    async (patch, send) => {
      const before = store.state.data;
      change(store, patch);
      // One after the other, so the last switch is also the last one that is saved.
      const sent = store.saving.then(send);
      store.saving = sent.catch(() => {});
      store.savedAt = Infinity;
      try {
        await sent;
        store.savedAt = Date.now();
      } catch (error) {
        store.savedAt = Date.now();
        change(store, Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])));
        throw error;
      }
    },
    [store],
  );
  const setOff = useCallback((off) => save({ off }, () => saveSwitches(companyId, off)), [save, companyId]);
  const setMorning = useCallback((hour) => save({ morning_at: hour }, () => saveMorning(companyId, hour)), [save, companyId]);
  const setDevice = useCallback((on) => change(store, { device: on }), [store]);
  return { ...state, reload, seen, setOff, setMorning, setDevice };
}
