// An amount that runs to its new value instead of jumping, so the eye sees that it changed and which way.
// Screen readers get the real amount straight away.
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { prefersReducedMotion } from '../lib/hooks.js';
import { formatMoney } from '../lib/money.js';

const RUN_MS = 700;

/** Runs from the number on screen to the new one, and always ends on exactly that. still: start on it, not on 0. */
function useCountUp(value, still) {
  const [shown, setShown] = useState(() => (still || prefersReducedMotion() ? value : 0));
  const at = useRef(shown);

  useEffect(() => {
    const show = (n) => {
      at.current = n;
      setShown(n);
    };
    const from = at.current;
    if (from === value) return undefined;
    // At once for people who turned motion off, and in a tab nobody is looking at.
    if (prefersReducedMotion() || document.hidden) {
      show(value);
      return undefined;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now) => {
      const done = Math.min(1, Math.max(0, (now - start) / RUN_MS));
      show(done === 1 ? value : Math.round(from + (value - from) * (1 - (1 - done) ** 4)));
      if (done < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}

/** value: minor units. still: do not run when it first appears, only when it changes later. */
export default function RunningAmount({ value, still = false }) {
  const { lang } = useI18n();
  const { company } = useAuth();
  const shown = useCountUp(value, still);
  return (
    <>
      <bdi aria-hidden="true">{formatMoney(shown, company.currency, lang)}</bdi>
      <span className="sr-only">{formatMoney(value, company.currency, lang)}</span>
    </>
  );
}
