// The button under a short list: "Show all (31)", and "Show fewer" once every row is there (see lib/shortList.js).
import { useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { prefersReducedMotion } from '../lib/hooks.js';
import { SHORT } from '../lib/shortList.js';
import { Button } from './ui/index.js';

/**
 * Goes right after the element with the rows.
 * total: how many rows the whole list has. Up to five there is nothing more to show, so there is no button.
 */
export default function ShowAll({ total, open, onChange, className = '' }) {
  const { t } = useI18n();
  const button = useRef(null);
  const pressedAt = useRef(null);

  // "Show fewer" takes rows away above the button. The page moves along, so the button stays where it was pressed,
  // with the short list right above it.
  useLayoutEffect(() => {
    const el = button.current;
    if (el && pressedAt.current !== null) {
      const before = window.scrollY;
      window.scrollBy({ top: el.getBoundingClientRect().top - pressedAt.current, behavior: 'instant' });
      // Other rows are above the button now: they come in softly.
      if (window.scrollY !== before && !prefersReducedMotion()) {
        el.previousElementSibling?.animate([{ opacity: 0.3, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
    }
    pressedAt.current = null;
  }, [open]);

  if (total <= SHORT) return null;
  return (
    <Button
      ref={button}
      variant="secondary"
      size="sm"
      block
      iconEnd={open ? ChevronUp : ChevronDown}
      className={className}
      aria-expanded={open}
      onClick={() => {
        if (open) pressedAt.current = button.current.getBoundingClientRect().top;
        onChange(!open);
      }}
    >
      {open ? t('common.showFewer') : t('common.showAll', { count: total })}
    </Button>
  );
}
