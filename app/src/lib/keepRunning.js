// An app on the home screen stays open for days, and has no button to load it again. Two things keep it working.

const KEY = 'app.reloadedAt';

export function keepRunning() {
  // A new version of the app went online meanwhile: the pages of the old one are gone. Load the new one, but only
  // once a minute, so that a phone with bad internet doesn't keep loading.
  window.addEventListener('vite:preloadError', () => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY)) < 60_000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  });

  // Opened without internet: public/offline.html instead of a white screen.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
