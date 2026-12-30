// A name box that offers parts from your parts list while typing (used on job and invoice lines).
// Picking a part fills the line; typing anything else keeps it a line typed by hand.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Package } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { formatMoney } from '../../lib/money.js';
import { useAnchoredLayer } from '../../lib/hooks.js';
import { formatQty, partNumbers, pickParts } from '../../lib/parts.js';
import { useUnitShort } from './PartBits.jsx';

/**
 * value / onChange(text): the line's text. linked: the line is a part from the list (no suggestions then).
 * parts: active parts to offer. onPick(part). showPrice: show the selling price (invoices) instead of the cost (jobs).
 */
export function PartNameInput({ value, onChange, linked, parts, onPick, currency, showPrice = false, className = 'input', ...input }) {
  const { t, lang } = useI18n();
  const unitShort = useUnitShort();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const found = !linked && open ? pickParts(parts, value) : [];
  const showList = found.length > 0;
  const active = Math.min(index, found.length - 1);
  const boxRef = useRef(null);
  // The list floats in its own layer, so the "Add part" button, the next line or the panel edge never cover it.
  const layer = useAnchoredLayer(boxRef, showList);

  // Escape closes only the list, not the whole form. (The form listens before React does, so this must be a direct listener.)
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !showList) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    box.addEventListener('keydown', onKey);
    return () => box.removeEventListener('keydown', onKey);
  }, [showList]);

  const pick = (part) => {
    onPick(part);
    setOpen(false);
    setIndex(0);
  };

  return (
    <div className="part-pick">
      <input
        {...input}
        ref={boxRef}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        onFocus={() => {
          setOpen(true);
          setIndex(0);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(ev) => {
          if (!showList) return;
          if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            const step = ev.key === 'ArrowDown' ? 1 : -1;
            setIndex((active + step + found.length) % found.length);
          } else if (ev.key === 'Enter') {
            ev.preventDefault();
            pick(found[active]);
          }
        }}
        onChange={(ev) => {
          onChange(ev.target.value);
          setOpen(true);
          setIndex(0);
        }}
      />
      {showList &&
        layer.container &&
        createPortal(
        <ul className={`part-suggest part-suggest--${layer.placement}`} style={layer.style} id={listId} role="listbox" aria-label={t('parts.pick.label')}>
          {found.map((p, i) => {
            const n = partNumbers(p, currency);
            const money = showPrice && n.sell !== null ? n.sell : n.cost;
            return (
              <li key={p.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  className={`part-suggest__item${i === active ? ' is-active' : ''}`}
                  // Keep the focus in the box, so the pick isn't lost when the list closes.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(p)}
                >
                  <span className="part-suggest__name">
                    <Package size={15} aria-hidden="true" className="part-suggest__icon" />
                    <span className="cell-strong">{p.name}</span>
                    {p.code && <bdi className="part-suggest__code">{p.code}</bdi>}
                  </span>
                  <span className="part-suggest__meta">
                    <span>
                      {t(showPrice && n.sell !== null ? 'parts.pick.price' : 'parts.pick.cost', { value: formatMoney(money, currency, lang) })}
                    </span>
                    {p.track_stock && (
                      <span className={`part-suggest__stock${n.inStock <= 0 ? ' is-out' : ''}`}>
                        {t('parts.pick.inStock', { qty: formatQty(n.inStock, lang), unit: unitShort(p.unit) })}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>,
          layer.container,
        )}
    </div>
  );
}

/** Small line under a linked row: "From your parts list · 8 pcs in stock". */
export function LinkedNote({ part, currency, extra = null }) {
  const { t, lang } = useI18n();
  const unitShort = useUnitShort();
  const n = part ? partNumbers(part, currency) : null;
  return (
    <p className="part-row__linked">
      <Package size={13} aria-hidden="true" />
      <span>{t('parts.pick.linked')}</span>
      {part?.track_stock && (
        <span className={n.inStock <= 0 ? 'part-row__out' : 'muted'}>
          {' · '}
          {t('parts.pick.inStock', { qty: formatQty(n.inStock, lang), unit: unitShort(part.unit) })}
        </span>
      )}
      {extra && <span className="muted"> · {extra}</span>}
    </p>
  );
}
