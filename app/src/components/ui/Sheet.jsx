// Drawer (slides in from the side) and Modal (centred box).
// On phones both become an iPhone-style bottom sheet that can be swiped down to close.
import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useFocusTrap, useLockBodyScroll, useMediaQuery, usePresence } from '../../lib/hooks.js';
import Button from './Button.jsx';

const PHONE = '(max-width: 640px)';
const CLOSE_DISTANCE = 110; // px dragged down before the sheet closes
const CLOSE_SPEED = 0.6; // px per ms: a quick flick also closes it

function Sheet({ kind, open, onClose, title, description, children, footer, size = 'md', dismissable = true, className = '', labelledBy }) {
  const { t } = useI18n();
  const isPhone = useMediaQuery(PHONE);
  const { mounted, shown } = usePresence(open, 340);
  const panelRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  const [drag, setDrag] = useState(0);
  const dragState = useRef(null);

  const close = () => {
    if (dismissable) onClose?.();
  };

  useLockBodyScroll(mounted);
  useFocusTrap(panelRef, shown, close);

  // Swipe down to close (phones only). Starts from the handle or the header.
  function onPointerDown(e) {
    if (!isPhone || !dismissable || e.button !== 0) return;
    if (e.target.closest('button, a, input, select, textarea')) return;
    dragState.current = { y: e.clientY, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e) {
    if (!dragState.current) return;
    const dy = e.clientY - dragState.current.y;
    // Pulling up gives a little resistance instead of moving freely.
    setDrag(dy > 0 ? dy : dy / 6);
  }
  function onPointerUp(e) {
    if (!dragState.current) return;
    const dy = e.clientY - dragState.current.y;
    const speed = dy / Math.max(1, performance.now() - dragState.current.t);
    dragState.current = null;
    if (dy > CLOSE_DISTANCE || speed > CLOSE_SPEED) onClose?.();
    setDrag(0);
  }

  if (!mounted) return null;

  const variant = isPhone ? 'bottom' : kind;
  const dragging = drag !== 0;
  const handlers = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };

  return createPortal(
    <div className={`sheet sheet--${variant} sheet--${size}${shown ? ' is-open' : ''}${className && ` ${className}`}`}>
      <div className="sheet__backdrop" onClick={close} aria-hidden="true" style={dragging ? { opacity: Math.max(0, 1 - drag / 400) } : undefined} />
      <div
        ref={panelRef}
        className={`sheet__panel${dragging ? ' is-dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        style={dragging ? { transform: `translateY(${drag}px)` } : undefined}
      >
        {variant === 'bottom' && (
          <div className="sheet__handle" {...handlers}>
            <span />
          </div>
        )}
        {(title || dismissable) && (
          <header className="sheet__head" {...(variant === 'bottom' ? handlers : {})}>
            <div className="sheet__titles">
              {title && (
                <h2 className="sheet__title" id={titleId}>
                  {title}
                </h2>
              )}
              {description && (
                <p className="sheet__desc" id={descId}>
                  {description}
                </p>
              )}
            </div>
            {dismissable && (
              <button type="button" className="icon-btn sheet__close" onClick={onClose} aria-label={t('common.close')}>
                <X size={20} />
              </button>
            )}
          </header>
        )}
        <div className="sheet__body">{children}</div>
        {footer && <footer className="sheet__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Side panel for forms and details (e.g. "Add lead"). */
export function Drawer(props) {
  return <Sheet kind="drawer" {...props} />;
}

/** Centred box for short tasks. size: sm | md | lg. Without a title, labelledBy is the id of the heading inside. */
export function Modal(props) {
  return <Sheet kind="modal" {...props} />;
}

/** "Are you sure?" box. tone="danger" makes the confirm button red. children: more details under the message. */
export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel, tone = 'primary', loading = false, children }) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      dismissable={!loading}
      size="sm"
      title={title}
      description={message}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} data-autofocus>
            {confirmLabel || t('common.confirm')}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
