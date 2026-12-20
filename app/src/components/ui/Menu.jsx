// Small pop-up list of actions under a button (e.g. the account menu).
import { useEffect, useId, useRef, useState } from 'react';
import { usePresence } from '../../lib/hooks.js';

/**
 * <Menu trigger={(props) => <button {...props}>…</button>} items={[{ label, icon, onSelect, to, tone }]} header={…} />
 * Arrow keys move between items, Escape closes, clicking outside closes.
 */
export default function Menu({ trigger, items, header, align = 'end' }) {
  const [open, setOpen] = useState(false);
  const { mounted, shown } = usePresence(open, 160);
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (shown) listRef.current?.querySelector('[role="menuitem"]')?.focus();
  }, [shown]);

  function onKeyDown(e) {
    const nodes = [...(listRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    const i = nodes.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      rootRef.current?.querySelector('[aria-haspopup]')?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nodes[(i + 1) % nodes.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="menu" ref={rootRef} onKeyDown={onKeyDown}>
      {trigger({
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? menuId : undefined,
        onClick: () => setOpen((v) => !v),
      })}
      {mounted && (
        <div ref={listRef} id={menuId} role="menu" className={`menu__list menu__list--${align}${shown ? ' is-open' : ''}`}>
          {header && <div className="menu__header">{header}</div>}
          {items.map((item, idx) =>
            item.divider ? (
              <div key={`d${idx}`} className="menu__divider" role="separator" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={`menu__item${item.tone === 'danger' ? ' menu__item--danger' : ''}`}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {item.icon && <item.icon size={17} strokeWidth={1.8} aria-hidden="true" className={item.flip ? 'flip-rtl' : undefined} />}
                <span>{item.label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
