// Runs next to the app, also when it is closed. It does two things and keeps none of your data:
//   1) A phone without internet: a clear page with "Try again" instead of a white screen.
//   2) Notifications: shows what the function "alerts" in Supabase sends, and opens the right page on a tap.
const CACHE = 'offline-1';
const PAGE = '/offline.html';
const NOTE = 'pending-open'; // the page someone asked for with a tap, for a minute (src/lib/push.js reads it)

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(PAGE, { cache: 'reload' }))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE && name !== NOTE).map((name) => caches.delete(name)));
      // The page is already on its way while this file starts, so the app does not open any slower.
      await self.registration.navigationPreload?.enable();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch {
        return (await caches.match(PAGE)) || Response.error();
      }
    })(),
  );
});

// ---------- Notifications ----------
const appWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data.json().notification || {};
  } catch {
    // Something else than our own message. A phone takes the permission away when nothing is shown, so we show a line anyway.
  }
  const { title, body = '', tag = '', lang, dir, navigate, app_badge: count } = message;
  const shown = self.registration.showNotification(title || 'CoolVane', {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    ...(tag ? { tag, renotify: true } : {}),
    ...(lang ? { lang } : {}),
    ...(dir ? { dir } : {}),
    data: { navigate },
  });
  const number = Number(count);
  const badge = Number.isInteger(number) && self.navigator.setAppBadge ? self.navigator.setAppBadge(number) : null;
  // The app is open: its list under the bell is read again.
  const told = appWindows().then((windows) => windows.forEach((w) => w.postMessage({ type: 'alert' })));
  event.waitUntil(Promise.allSettled([shown, badge, told]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const home = self.location.origin;
  let page = new URL('/', home);
  try {
    page = new URL(event.notification.data?.navigate || '/', home);
  } catch {
    // Not an address: the first page.
  }
  if (page.origin !== home) page = new URL('/', home);
  const path = page.pathname + page.search;

  event.waitUntil(
    (async () => {
      const note = new Response(JSON.stringify({ path, at: Date.now() }), { headers: { 'content-type': 'application/json' } });
      await caches.open(NOTE).then((cache) => cache.put('/pending', note)).catch(() => {});
      const windows = await appWindows();
      const open = windows.find((w) => w.visibilityState === 'visible') || windows[0];
      if (open) {
        try {
          await open.focus();
          open.postMessage({ type: 'open', path });
          return;
        } catch {
          // This window can't come forward: open a new one.
        }
      }
      await self.clients.openWindow(page.href);
    })(),
  );
});
