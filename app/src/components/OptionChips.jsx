// Chips for a lead source, a service or an expense category, with a "+" chip to add the company's own.
// A new name is saved for the whole company and selected straight away.
import { useEffect, useId, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useCompanyOptions } from '../lib/useCompanyOptions.js';
import { MAX_OPTION_LABEL, checkOptionLabel } from '../lib/options.js';
import { errorKey } from '../lib/authErrors.js';
import { useToast } from './ui/index.js';

export const ADD_TEXT = { lead_source: 'options.addSource', service: 'options.addService', expense_category: 'options.addCategory' };
export const PLACEHOLDER = { lead_source: 'options.sourcePlaceholder', service: 'options.servicePlaceholder', expense_category: 'options.categoryPlaceholder' };

/** iconOf: gives the icon for a value, for lists where every choice has one. */
export default function OptionChips({ kind, label, value, onChange, error, hint, allowClear = false, iconOf = null }) {
  const { t } = useI18n();
  const toast = useToast();
  const options = useCompanyOptions();
  const groupName = useId();
  const inputId = useId();
  const inputRef = useRef(null);

  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [addError, setAddError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Keep the current value visible even if it was hidden in Settings later.
  const choices = options.choices(kind, value || null);

  function close() {
    setAdding(false);
    setText('');
    setAddError(null);
  }

  // Escape closes the little box only (not the whole panel). Native listener so it runs before the panel's.
  useEffect(() => {
    const el = inputRef.current;
    if (!adding || !el) return undefined;
    el.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [adding]);

  async function save() {
    if (busy) return;
    const problem = checkOptionLabel(text);
    if (problem) {
      setAddError(t(problem === 'errors.tooLong' ? 'options.tooLong' : problem, { max: MAX_OPTION_LABEL }));
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const result = await options.add(kind, text);
      onChange(result.value);
      const name = result.label;
      if (result.existed) toast.info(t('options.alreadyThere', { name }));
      else toast.success(t('options.added', { name }));
      close();
    } catch (err) {
      setAddError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className={`field chips-field${error ? ' field--error' : ''}`}>
      <legend className="field__label">{label}</legend>
      <div className="chips">
        {choices.map((o) => {
          const Icon = iconOf?.(o.value);
          return (
            <label key={o.value} className={`chip${Icon ? ' chip--icon' : ''}${value === o.value ? ' is-on' : ''}`}>
              <input
                type="radio"
                className="chip__input"
                name={groupName}
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                onClick={() => {
                  if (allowClear && value === o.value) onChange('');
                }}
              />
              {Icon && <Icon size={16} strokeWidth={1.9} aria-hidden="true" />}
              <span>{o.label}</span>
            </label>
          );
        })}
        {!adding && options.ready && (
          <button type="button" className="chip chip--add" onClick={() => setAdding(true)} aria-label={t(ADD_TEXT[kind])} title={t(ADD_TEXT[kind])}>
            <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>

      {adding && (
        <div className={`chip-add${addError ? ' field--error' : ''}`}>
          <label className="sr-only" htmlFor={inputId}>
            {t(ADD_TEXT[kind])}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            className="input chip-add__input"
            value={text}
            maxLength={MAX_OPTION_LABEL + 10}
            placeholder={t(PLACEHOLDER[kind])}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={addError ? 'true' : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setAddError(null);
            }}
            onKeyDown={(e) => {
              // Enter adds the name; it must not submit the whole form.
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            }}
          />
          <button type="button" className="btn btn--primary btn--md chip-add__save" onClick={save} disabled={busy} aria-busy={busy || undefined}>
            {busy ? <span className="btn__spinner" aria-hidden="true" /> : <Check size={18} strokeWidth={2} aria-hidden="true" className="btn__icon" />}
            <span className="btn__label">{t('common.add')}</span>
          </button>
          <button type="button" className="icon-btn chip-add__cancel" onClick={close} aria-label={t('common.cancel')} disabled={busy}>
            <X size={18} aria-hidden="true" />
          </button>
          {addError ? <p className="field__error chip-add__msg">{addError}</p> : <p className="field__hint chip-add__msg">{t('options.addHint')}</p>}
        </div>
      )}

      {error ? <p className="field__error">{error}</p> : hint ? <p className="field__hint">{hint}</p> : null}
    </fieldset>
  );
}
