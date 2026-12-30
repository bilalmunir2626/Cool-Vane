// The app on the home screen of a phone or tablet: which phone and browser this is, when to ask, and how to add it.
//   Android: most browsers offer to install the app by themselves. We keep that offer, so one tap is enough.
//   iPhone and iPad: Apple has no such offer. The person adds it from the Share menu, and we show them how.

const KEY = 'app.install';
export const ASK_AGAIN = 3 * 24 * 60 * 60 * 1000; // "Not now" is a no for 3 days

// ---------- Which phone, which browser ----------

// Pages opened inside another app (a link in an Instagram message, for example) can't be added from there.
const INSIDE_APPS = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|BytedanceWebview|TikTok|Twitter|LinkedInApp|Pinterest|MicroMessenger|WhatsApp|Line\/|GSA\//i;
const RTL_LANGUAGES = /^(ar|arc|ckb|dv|fa|he|iw|ks|ps|sd|ug|ur|yi)\b/i;

const major = (ua, name) => Number(new RegExp(`${name}(\\d+)`).exec(ua)?.[1] ?? 0);

function systemOf({ ua, touchPoints, coarse, shortSide }) {
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua)) return 'ipad';
  if (/Android|OpenHarmony|HarmonyOS/.test(ua)) return 'android';
  // iPads say that they are a Mac, and so does an iPhone that was asked for the desktop version of a site.
  if (/Macintosh/.test(ua) && touchPoints > 1) return shortSide < 600 ? 'iphone' : 'ipad';
  // Large Android tablets say that they are a computer with Linux.
  if (/X11; Linux/.test(ua) && touchPoints > 1 && coarse) return 'android';
  return 'computer';
}

function appleGuide(system, ua) {
  // Every real browser on an iPhone has "Safari" in its name. A page inside another app does not.
  if (INSIDE_APPS.test(ua) || !/Safari\//.test(ua)) return 'openSafari';
  if (/CriOS|FxiOS/.test(ua)) return 'appleShare';
  if (/EdgiOS|OPiOS|OPT\/|OPX\/|DuckDuckGo|Ddg\/|YaBrowser|UCBrowser/.test(ua)) return 'appleOther';
  const version = major(ua, 'Version/');
  if (system === 'ipad') return version >= 26 ? 'ipad' : 'ipadOld';
  if (version >= 27) return 'safari27';
  return version >= 26 ? 'safari26' : 'safariOld';
}

function androidGuide(ua) {
  // Samsung's own browser: phones often refuse what it installs ("Unsafe app blocked"). In Chrome it works.
  if (/SamsungBrowser/.test(ua) || INSIDE_APPS.test(ua) || /; wv\)/.test(ua)) return 'openChrome';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Chrome\//.test(ua) && !/EdgA|OPR\/|HuaweiBrowser|MiuiBrowser|HeyTapBrowser|VivoBrowser|DuckDuckGo|UCBrowser|YaBrowser/.test(ua)) return 'chrome';
  return 'androidOther';
}

/** { system: iphone | ipad | android | computer, guide: a key of GUIDES (null on computers), language, rtl } */
export function readDevice(env) {
  const system = systemOf(env);
  const { ua, language } = env;
  let guide = null;
  if (system === 'android') guide = androidGuide(ua);
  else if (system !== 'computer') guide = appleGuide(system, ua);
  return {
    system,
    guide,
    // The words in the browser's own menus are in the language of the phone, whatever language the app is in.
    language: /^(ar|en)\b/i.exec(language || '')?.[1].toLowerCase() ?? null,
    // On a phone in Arabic those menus are the other way round too.
    rtl: RTL_LANGUAGES.test(language || ''),
  };
}

// The steps of each guide. A step has a sentence (install.steps), the words on the phone (install.labels) and a picture.
export const GUIDES = {
  safari27: ['pageMenu', 'share', 'addToHome', 'add'],
  safari26: ['moreMenu', 'share', 'viewMore', 'addToHome', 'add'],
  safariOld: ['shareBottom', 'addInList', 'add'],
  ipad: ['shareTop', 'viewMore', 'addToHome', 'add'],
  ipadOld: ['shareTop', 'addInList', 'add'],
  appleShare: ['shareBar', 'addAny', 'add'],
  appleOther: ['shareAny', 'addAny', 'add'],
  chrome: ['androidMenu', 'chromeInstall', 'confirm'],
  firefox: ['androidMenu', 'androidAdd', 'confirm'],
  androidOther: ['anyMenu', 'androidAdd', 'confirm'],
  // No steps: the page has to be opened in another browser first.
  openSafari: [],
  openChrome: [],
};

const env = () => ({
  ua: navigator.userAgent,
  touchPoints: navigator.maxTouchPoints || 0,
  coarse: window.matchMedia('(pointer: coarse)').matches,
  shortSide: Math.min(window.screen.width, window.screen.height),
  language: navigator.language,
});
export const thisDevice = () => readDevice(env());

/** Opened from its icon on the home screen, not in a browser. */
export const isHomeScreenApp = () =>
  navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches);

/** The same on an iPhone or iPad, where files and printing work differently from the browser. */
export const isAppleApp = () => ['iphone', 'ipad'].includes(systemOf(env())) && isHomeScreenApp();

/** Opens a page in Chrome, whichever browser this is. Without Chrome on the phone, its page in the store opens. */
export function chromeLink({ host, pathname }) {
  const store = encodeURIComponent('https://play.google.com/store/apps/details?id=com.android.chrome');
  return `intent://${host}${pathname}?install#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${store};end`;
}
/** Opens a page in Safari, from inside another app or from the home screen app. */
export const safariLink = ({ host, pathname, search = '' }) => `x-safari-https://${host}${pathname}${search}`;

// ---------- When to ask ----------

/**
 * record: { at, added } from the last answer, or null. offered: the browser offers to install the app right now.
 * An added app that is offered again was removed from the phone, so after 3 days we may ask again.
 */
export function shouldAsk(record, now, offered = false) {
  if (!record) return true;
  if (record.added && !offered) return false;
  return now - record.at >= ASK_AGAIN;
}

/** What was saved, made safe: nothing readable is null, and a time in the future (a wrong clock) counts as now. */
export function readRecord(text, now) {
  try {
    const { at, added } = JSON.parse(text);
    return Number.isFinite(at) ? { at: Math.min(at, now), added: added === true } : null;
  } catch {
    return null;
  }
}

let kept = null; // for browsers that don't let a page save anything
export function lastAnswer(now = Date.now()) {
  try {
    const text = localStorage.getItem(KEY);
    const record = readRecord(text, now);
    if (record && record.at !== JSON.parse(text).at) saveAnswer(record);
    return record ?? kept;
  } catch {
    return kept;
  }
}
function saveAnswer(record) {
  kept = record;
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Nothing can be saved here: it is remembered until the page is closed.
  }
}
export const rememberNotNow = () => saveAnswer({ at: Date.now(), added: false });
export const rememberAdded = () => saveAnswer({ at: Date.now(), added: true });

// ---------- What the browser offers ----------

// offer: the browser's own "install" question, ready to be asked. added: it was added while this page is open.
// open: someone chose "Add to home screen" in Settings. asked: the address has ?install, so don't wait 3 days.
let state = { offer: null, added: false, open: false, asked: false };
const listeners = new Set();
function set(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}
export const installState = () => state;
export function onInstallChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** Opens the pop-up. added: with the message that it is on the home screen now. */
export const openInstall = (added = false) => set({ open: true, added });
export const closeInstall = () => set({ open: false, asked: false, added: false });

/** Whether this browser can offer it at all. The offer itself comes after about 30 seconds in the app. */
export const canOffer = () => 'onbeforeinstallprompt' in window;

/** Asks the browser's own question. Resolves to accepted, dismissed or failed. */
export async function askBrowser() {
  const { offer } = state;
  if (!offer) return 'failed';
  set({ offer: null }); // an offer can be used once. After a "no" the browser sends a new one.
  try {
    await offer.prompt();
    return (await offer.userChoice).outcome;
  } catch {
    return 'failed';
  }
}

/** Is the app on this phone already? Only Chrome on Android can tell. */
export async function isInstalled() {
  try {
    return (await navigator.getInstalledRelatedApps()).length > 0;
  } catch {
    return false;
  }
}

/** Runs once, before the app is drawn. index.html keeps an offer that came even earlier. */
export function startInstall() {
  set({ offer: window.installOffer ?? null });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set({ offer: event });
  });
  window.addEventListener('appinstalled', () => {
    rememberAdded();
    set({ offer: null, added: true });
  });

  const params = new URLSearchParams(window.location.search);
  if (params.has('install')) {
    params.delete('install');
    set({ asked: true });
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest && `?${rest}`}${window.location.hash}`);
  }
}
