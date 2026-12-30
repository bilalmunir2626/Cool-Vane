// Short messages that slide in and leave by themselves ("Lead saved", "Could not save").
// A toast can carry one action button, e.g. "Undo" after moving a job.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';

const ToastContext = createContext(null);
const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info };
const DURATION = { success: 3500, info: 4500, error: 6500 };
const ACTION_DURATION = 7000; // a little longer when there is a button to press
const MAX_VISIBLE = 3;

function ToastItem({ toast, onDismiss }) {
  const { t } = useI18n();
  const [state, setState] = useState('entering');
  const timer = useRef(null);
  const remaining = useRef(toast.duration);
  const startedAt = useRef(0);
  const Icon = ICONS[toast.tone] || Info;

  const leave = useCallback(() => {
    setState('leaving');
    setTimeout(() => onDismiss(toast.id), 220);
  }, [onDismiss, toast.id]);

  const start = useCallback(() => {
    clearTimeout(timer.current);
    startedAt.current = Date.now();
    timer.current = setTimeout(leave, remaining.current);
  }, [leave]);
  // The mouse rests on the message: it waits. A message that has just appeared under the mouse
  // (the Save button was there) has not started counting yet, so there is nothing to pause.
  const pause = () => {
    if (!startedAt.current) return;
    clearTimeout(timer.current);
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    startedAt.current = 0;
  };

  useEffect(() => {
    const id = requestAnimationFrame(() => setState('shown'));
    start();
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer.current);
    };
  }, [start]);

  return (
    <div className={`toast toast--${toast.tone} is-${state}`} onMouseEnter={pause} onMouseLeave={start} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon className="toast__icon" size={20} strokeWidth={1.9} aria-hidden="true" />
      <div className="toast__text">
        <p className="toast__title">{toast.title}</p>
        {toast.message && <p className="toast__msg">{toast.message}</p>}
      </div>
      {toast.action && (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            toast.action.onClick();
            leave();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast__close" onClick={leave} aria-label={t('common.dismiss')}>
        <X size={16} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((x) => x.id !== id)), []);

  // options.action: { label, onClick } shows a button (e.g. Undo).
  const show = useCallback((tone, title, message, options = {}) => {
    const id = nextId.current++;
    const { action = null } = options;
    setToasts((list) => [...list.slice(-(MAX_VISIBLE - 1)), { id, tone, title, message, action, duration: action ? ACTION_DURATION : DURATION[tone] }]);
    return id;
  }, []);

  const api = useMemo(
    () => ({
      success: (title, message, options) => show('success', title, message, options),
      error: (title, message, options) => show('error', title, message, options),
      info: (title, message, options) => show('info', title, message, options),
      dismiss,
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {toasts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

/** const toast = useToast(); toast.success(t('toast.saved')); */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
