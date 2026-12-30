// Settings > Your own choices: lead sources, services and expense categories (rename, hide, show, add).
import { useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Alert } from '../components/Ui.jsx';
import { ADD_TEXT, PLACEHOLDER } from '../components/OptionChips.jsx';
import { Badge, Button, Skeleton, useToast } from '../components/ui/index.js';
import { useCompanyOptions } from '../lib/useCompanyOptions.js';
import { MAX_OPTION_LABEL, OPTION_KINDS, checkOptionLabel, findSameLabel, tidyLabel } from '../lib/options.js';
import { errorKey } from '../lib/authErrors.js';

function labelError(t, err) {
  if (typeof err === 'string') return t(err === 'errors.tooLong' ? 'options.tooLong' : err, { max: MAX_OPTION_LABEL });
  if (err?.code === '23505') return t('errors.duplicateName');
  // The database does not know expense categories before 13_expenses.sql has been run.
  if (err?.code === '23514') return t('expenses.missingText');
  return t(errorKey(err));
}

function OptionRow({ option, canManage }) {
  const { t } = useI18n();
  const toast = useToast();
  const { items, update, names } = useCompanyOptions();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(option.label);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function rename(e) {
    e.preventDefault();
    const name = tidyLabel(text);
    if (name === option.label) {
      setEditing(false);
      return;
    }
    const problem = checkOptionLabel(name);
    const same = problem ? null : findSameLabel(option.kind, name, items, names[option.kind]);
    if (problem || (same && same.value !== option.id)) {
      setError(labelError(t, problem || 'errors.duplicateName'));
      return;
    }
    setBusy(true);
    try {
      const row = await update(option.id, { label: name });
      toast.success(t('settings.options.renamed', { name: row.label }));
      setEditing(false);
      setError(null);
    } catch (err) {
      setError(labelError(t, err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    setBusy(true);
    try {
      const row = await update(option.id, { hidden: !option.hidden });
      toast.success(t(row.hidden ? 'settings.options.hiddenToast' : 'settings.options.shownToast', { name: row.label }));
    } catch (err) {
      toast.error(t('toast.saveFailed'), labelError(t, err));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="opt-row opt-row--edit">
        <form className="opt-row__form" onSubmit={rename} noValidate>
          <input
            className="input"
            value={text}
            maxLength={MAX_OPTION_LABEL + 10}
            aria-label={t('settings.options.renameLabel', { name: option.label })}
            aria-invalid={error ? 'true' : undefined}
            autoFocus
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setEditing(false);
                setText(option.label);
                setError(null);
              }
            }}
          />
          <Button type="submit" size="sm" icon={Check} loading={busy}>
            {t('common.save')}
          </Button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('common.cancel')}
            onClick={() => {
              setEditing(false);
              setText(option.label);
              setError(null);
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </form>
        {error && <p className="field__error">{error}</p>}
      </li>
    );
  }

  return (
    <li className={`opt-row${option.hidden ? ' is-hidden' : ''}`}>
      <span className="opt-row__name">{option.label}</span>
      {option.hidden && <Badge>{t('settings.options.hidden')}</Badge>}
      {canManage && (
        <span className="opt-row__actions">
          <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditing(true)} disabled={busy}>
            {t('settings.options.rename')}
          </Button>
          <Button variant="ghost" size="sm" icon={option.hidden ? Eye : EyeOff} onClick={toggle} disabled={busy}>
            {option.hidden ? t('settings.options.show') : t('settings.options.hide')}
          </Button>
        </span>
      )}
    </li>
  );
}

function AddRow({ kind }) {
  const { t } = useI18n();
  const toast = useToast();
  const { add } = useCompanyOptions();
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const problem = checkOptionLabel(text);
    if (problem) {
      setError(labelError(t, problem));
      return;
    }
    setBusy(true);
    try {
      const result = await add(kind, text);
      const name = result.label;
      if (result.existed) toast.info(t('options.alreadyThere', { name }));
      else toast.success(t('options.added', { name }));
      setText('');
      setError(null);
    } catch (err) {
      setError(labelError(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="opt-add" onSubmit={submit} noValidate>
      <input
        className="input"
        value={text}
        maxLength={MAX_OPTION_LABEL + 10}
        placeholder={t(PLACEHOLDER[kind])}
        aria-label={t(ADD_TEXT[kind])}
        aria-invalid={error ? 'true' : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
      />
      <Button type="submit" variant="secondary" icon={Plus} loading={busy}>
        {t('settings.options.add')}
      </Button>
      {error && <p className="field__error opt-add__msg">{error}</p>}
    </form>
  );
}

function KindSection({ kind, title, canAdd, canManage }) {
  const { t } = useI18n();
  const { items, ready, label } = useCompanyOptions();
  const own = items.filter((o) => o.kind === kind);
  const builtIn = OPTION_KINDS[kind].builtIn.map((k) => label(kind, k)).join(t('settings.options.separator'));
  return (
    <section className="opt-section">
      <h3 className="opt-section__title">{title}</h3>
      <p className="opt-section__builtin">{t('settings.options.builtIn', { names: builtIn })}</p>
      {!ready ? (
        <div className="opt-list">
          <Skeleton width="60%" height={14} />
        </div>
      ) : own.length === 0 ? (
        <p className="opt-section__empty">{t('settings.options.empty')}</p>
      ) : (
        <ul className="opt-list">
          {own.map((o) => (
            <OptionRow key={o.id} option={o} canManage={canManage} />
          ))}
        </ul>
      )}
      {canAdd && ready && <AddRow kind={kind} />}
    </section>
  );
}

export default function OptionsSettings() {
  const { t } = useI18n();
  const { role } = useAuth();
  const { error, ready, reload } = useCompanyOptions();
  const canManage = role === 'owner' || role === 'admin';
  const canAdd = canManage || role === 'office';

  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">{t('settings.options.title')}</h2>
      </div>
      <p className="panel__lead">{t('settings.options.text')}</p>
      {!canManage && canAdd && <Alert kind="info">{t('settings.options.onlyOwner')}</Alert>}
      {error && !ready ? (
        <Alert>
          {t(errorKey(error))}{' '}
          <button type="button" className="link-btn link-btn--inline" onClick={reload}>
            {t('common.tryAgain')}
          </button>
        </Alert>
      ) : (
        <div className="opt-sections">
          <KindSection kind="lead_source" title={t('settings.options.sources')} canAdd={canAdd} canManage={canManage} />
          <KindSection kind="service" title={t('settings.options.services')} canAdd={canAdd} canManage={canManage} />
          <KindSection kind="expense_category" title={t('settings.options.categories')} canAdd={canAdd} canManage={canManage} />
        </div>
      )}
    </section>
  );
}
