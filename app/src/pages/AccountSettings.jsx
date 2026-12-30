// Settings > Your account: who is signed in, and changing your own password.
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { PasswordField } from '../components/Fields.jsx';
import { Alert } from '../components/Ui.jsx';
import { Button, useToast } from '../components/ui/index.js';
import { errorKey } from '../lib/authErrors.js';
import { supabase } from '../lib/supabase.js';
import { MAX_PASSWORD, MIN_PASSWORD } from '../lib/team.js';
import { Email } from './team/TeamBits.jsx';

const EMPTY = { current: '', next: '' };

function ChangePassword({ email, onClose }) {
  const { t } = useI18n();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);

  const change = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
    setFailed(null);
  };
  const err = (key) => errors[key] && t(errors[key]);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const found = {};
    if (!form.current) found.current = 'errors.required';
    if (!form.next) found.next = 'errors.required';
    else if (form.next.length < MIN_PASSWORD) found.next = 'errors.passwordShort';
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    // Someone could be sitting at a phone that was left open: only who knows the current password can change it.
    const check = await supabase.auth.signInWithPassword({ email, password: form.current });
    if (check.error) {
      const key = errorKey(check.error);
      if (key === 'errors.invalidCredentials') setErrors({ current: 'errors.currentPassword' });
      else setFailed(key);
      setBusy(false);
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: form.next, current_password: form.current });
    setBusy(false);
    if (error) {
      const key = errorKey(error);
      if (['errors.weakPassword', 'errors.samePassword', 'errors.tooLong'].includes(key)) setErrors({ next: key });
      else setFailed(key);
      return;
    }
    toast.success(t('settings.password.changed'), t('settings.password.changedText'));
    onClose();
  }

  return (
    <form className="form account-password fade-in" onSubmit={submit} noValidate>
      {failed && <Alert>{t(failed)}</Alert>}
      {/* So the browser saves the new password with the right email */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label={t('settings.password.current')} autoComplete="current-password" maxLength={MAX_PASSWORD} value={form.current} onChange={change('current')} error={err('current')} autoFocus />
      <PasswordField label={t('auth.newPassword')} autoComplete="new-password" maxLength={MAX_PASSWORD} value={form.next} onChange={change('next')} error={err('next')} hint={t('auth.passwordHint')} />
      <div className="form__actions">
        <Button type="submit" loading={busy}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

export default function AccountSettings() {
  const { t } = useI18n();
  const { user, membership, role } = useAuth();
  const [changing, setChanging] = useState(false);
  const rows = [
    [t('staff.name'), membership.full_name],
    [t('settings.signedInAs'), <Email address={user?.email} />],
    [t('settings.role'), t(`roles.${role}`)],
  ].filter(([, value]) => value);
  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">{t('settings.account')}</h2>
      </div>
      <dl className="ledger ledger--plain pay-ledger">
        {rows.map(([label, value]) => (
          <div className="ledger__row" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {changing ? (
        <ChangePassword email={user.email} onClose={() => setChanging(false)} />
      ) : (
        <Button variant="secondary" className="account-password" icon={KeyRound} onClick={() => setChanging(true)}>
          {t('settings.password.title')}
        </Button>
      )}
    </section>
  );
}
