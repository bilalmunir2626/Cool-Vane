// Today in the company's time zone, for pages that stay open for a long time.
// At midnight the page moves on to the new day by itself, so a salary that comes off
// the profit today, or a new month, shows without refreshing the browser.
import { useEffect, useState } from 'react';
import { todayKey } from './time.js';

const CHECK_EVERY = 30_000;

export function useToday(timeZone) {
  const [today, setToday] = useState(() => todayKey(timeZone));
  useEffect(() => {
    const check = () => setToday(todayKey(timeZone)); // the same day changes nothing on screen
    check();
    const id = setInterval(check, CHECK_EVERY);
    // Timers stand still while a computer sleeps: look at the clock again when the page is back in view.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [timeZone]);
  return today;
}
