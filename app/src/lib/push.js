// Notifications on this phone or computer: may we, turning them on and off, and what happens on a tap.
// The browser gives every device an address of its own (a "subscription"). The database keeps it, the function "alerts"
// sends to it, and public/sw.js shows what arrives, also when the app is closed.
import { deviceState } from './alerts.js';
import { deviceOff, deviceOn } from './alertsApi.js';
import { isHomeScreenApp, thisDevice } from './install.js';

const KEY = 'app.alerts'; // { userId: { at, on } }: the last answer of each person on this device
const NOTE = 'pending-open'; // see openedFrom()

/** The page needs public/sw.js, which only runs in the finished app (not with "npm run dev"). */
const supported = () => import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const alertDevice = () => deviceState({ supported: supported(), permission: window.Notification?.permission, system: thisDevice().system, homeScreen: isHomeScreenApp() });

const within = (ms, promise, otherwise) => Promise.race([promise, new Promise((done) => setTimeout(() => done(otherwise), ms))]);

// ---------- The last answer ----------
function answers() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
export function lastAlertAnswer(userId, now = Date.now()) {
  const { at, on } = answers()[userId] ?? {};
  return Number.isFinite(at) ? { at: Math.min(at, now), on: on === true } : null;
}
export function rememberAlertAnswer(userId, on) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...answers(), [userId]: { at: Date.now(), on } }));
  } catch {
    // Nothing can be saved here: the person is asked again the next time.
  }
}

// ---------- The address of this device ----------
const toBase64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function subscription() {
  if (!supported()) return null;
  try {
    const worker = await navigator.serviceWorker.getRegistration();
    return (await worker?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}
/** What the database knows this device by, or null. */
export const deviceAddress = async () => (await subscription())?.endpoint ?? null;

function refusal(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

async function subscribe(key) {
  const worker = await within(10_000, navigator.serviceWorker.ready, null);
  if (!worker) throw refusal('alerts_no_push');
  const old = await worker.pushManager.getSubscription();
  if (old) {
    const its = old.options?.applicationServerKey;
    if (!its || toBase64(its) === key) return old;
    await old.unsubscribe(); // made with other keys: nothing could be sent to it
  }
  try {
    return await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(key) });
  } catch (error) {
    if (window.Notification.permission === 'denied') throw refusal('alerts_blocked');
    console.warn('push', error);
    throw refusal('alerts_no_push');
  }
}

async function register(companyId, key, lang) {
  const sub = await subscribe(key);
  await deviceOn(companyId, { endpoint: sub.endpoint, p256dh: toBase64(sub.getKey('p256dh')), auth: toBase64(sub.getKey('auth')) }, lang);
}

/**
 * Has to be called straight from a tap: phones only then show their own question.
 * Resolves to on, blocked (the person said no) or closed (they closed the question).
 */
export async function turnOn({ companyId, userId, key, lang }) {
  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    rememberAlertAnswer(userId, false);
    return permission === 'denied' ? 'blocked' : 'closed';
  }
  await register(companyId, key, lang);
  rememberAlertAnswer(userId, true);
  return 'on';
}

export async function turnOff(userId) {
  const address = await deviceAddress();
  if (address) await deviceOff(address);
  rememberAlertAnswer(userId, false);
}

/**
 * Once after opening the app, and after changing the language. Phones sometimes give a device a new address, and the
 * database must know it. Only for someone who turned notifications on here. Never asks anything.
 */
export async function keepOn({ companyId, userId, key, lang }) {
  if (!key || !supported() || window.Notification.permission !== 'granted' || !lastAlertAnswer(userId)?.on) return false;
  await register(companyId, key, lang);
  return true;
}

/** Before signing out: this device gets nothing more, and what is still on the screen goes away. */
export async function forgetDevice() {
  if (!supported()) return;
  await within(
    2_500,
    (async () => {
      const address = await deviceAddress();
      if (address) await deviceOff(address);
      const worker = await navigator.serviceWorker.getRegistration();
      (await worker?.getNotifications())?.forEach((n) => n.close());
    })().catch(() => {}),
  );
  showCount(0);
}

/** The number on the icon of the app. */
export function showCount(count) {
  const done = count > 0 ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.();
  done?.catch(() => {});
}

// ---------- A tap on a notification ----------
/**
 * onOpen(path): the person tapped a notification. onArrive(): one has just arrived while the app is open.
 * Some iPhones open the app on its first page, whatever the notification said. So public/sw.js also leaves a note.
 */
export function listenForTaps({ onOpen, onArrive }) {
  if (!supported()) return () => {};
  async function readNote() {
    if (document.visibilityState !== 'visible' || !window.caches) return;
    try {
      const cache = await caches.open(NOTE);
      const note = await (await cache.match('/pending'))?.json();
      if (!note) return;
      await cache.delete('/pending');
      if (Date.now() - note.at < 60_000 && note.path !== window.location.pathname + window.location.search) onOpen(note.path);
    } catch {
      // No note.
    }
  }
  function onMessage({ data }) {
    if (data?.type === 'alert') onArrive();
    if (data?.type === 'open') {
      if (window.caches) caches.open(NOTE).then((cache) => cache.delete('/pending')).catch(() => {});
      onOpen(data.path);
    }
  }
  navigator.serviceWorker.addEventListener('message', onMessage);
  document.addEventListener('visibilitychange', readNote);
  readNote();
  return () => {
    navigator.serviceWorker.removeEventListener('message', onMessage);
    document.removeEventListener('visibilitychange', readNote);
  };
}
