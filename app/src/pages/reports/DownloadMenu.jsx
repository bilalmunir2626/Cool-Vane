// A button with the files that can be saved: PDF, Excel, CSV.
// The list is drawn in a layer above everything, so the cards around the button can never cover or cut it.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAnchoredLayer, usePresence } from '../../lib/hooks.js';
import { Button } from '../../components/ui/index.js';

const ICONS = { pdf: FileText, excel: FileSpreadsheet, csv: Sheet };

/**
 * kinds: which files, for example ['excel', 'csv']. onChoose(kind) makes the file and can take a moment.
 * list: the name of one list. Without it, it is the big button for the whole report.
 */
export default function DownloadMenu({ kinds, list, disabled = false, onChoose }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { mounted, shown } = usePresence(open, 160);
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const menuId = useId();
  const layer = useAnchoredLayer(boxRef, mounted, { align: 'end', minWidth: 272, maxHeight: 280, gap: 6 });

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!boxRef.current?.contains(e.target) && !listRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (shown) listRef.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [shown]);

  const close = () => {
    setOpen(false);
    boxRef.current?.querySelector('button')?.focus({ preventScroll: true });
  };

  function onKeyDown(e) {
    const items = [...listRef.current.querySelectorAll('[role="menuitem"]')];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (step) {
      e.preventDefault();
      items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    }
  }

  async function choose(kind) {
    close();
    setBusy(true);
    await onChoose(kind);
    setBusy(false);
  }

  const button = {
    icon: Download,
    loading: busy,
    disabled,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': mounted ? menuId : undefined,
    onClick: () => setOpen((v) => !v),
  };
  return (
    <span className="rep-download" ref={boxRef}>
      {list ? (
        <Button variant="ghost" size="sm" aria-label={t('reports.download.list', { name: list })} title={t('reports.download.list', { name: list })} {...button} />
      ) : (
        <Button variant="cta" {...button}>
          {t('reports.download.button')}
        </Button>
      )}
      {mounted &&
        layer.container &&
        createPortal(
          <div ref={listRef} id={menuId} role="menu" aria-label={list ? t('reports.download.list', { name: list }) : t('reports.download.button')} className={`rep-menu rep-menu--${layer.placement}${shown ? ' is-open' : ''}`} style={layer.style} onKeyDown={onKeyDown}>
            {kinds.map((kind) => {
              const Icon = ICONS[kind];
              return (
                <button key={kind} type="button" role="menuitem" tabIndex={-1} className="rep-menu__item" onClick={() => choose(kind)}>
                  <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                  <span className="rep-menu__text">
                    <span className="rep-menu__name">{t(`reports.download.${kind}`)}</span>
                    <span className="rep-menu__hint">{t(`reports.download.${kind}${list ? 'List' : ''}Hint`)}</span>
                  </span>
                </button>
              );
            })}
          </div>,
          layer.container,
        )}
    </span>
  );
}
