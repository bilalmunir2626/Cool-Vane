import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { errorKey } from '../../lib/authErrors.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert, Splash } from '../../components/Ui.jsx';
import { PasswordField } from '../../components/Fields.jsx';
import AuthLayout from './AuthLayout.jsx';

// The reset email link opens this page already signed in, so the user can pick a new password.
export default function ResetPassword() {
  const { t } = useI18n();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (session === undefined) return <Splash />;

  if (!session) {
    return (
      <AuthLayout title={t('auth.setNewTitle')} footer={<Link to="/forgot-password">{t('auth.sendReset')}</Link>}>
        <Alert>{t('auth.resetLinkInvalid')}</Alert>
      </AuthLayout>
    );
  }

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (password.length < 8) errs.password = password ? 'errors.passwordShort' : 'errors.required';
    if (!confirm) errs.confirm = 'errors.required';
    else if (confirm !== password) errs.confirm = 'errors.passwordMismatch';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(errorKey(error));
    else navigate('/', { replace: true });
  }

  return (
    <AuthLayout title={t('auth.setNewTitle')}>
      <form className="form" onSubmit={submit} noValidate>
        {error && <Alert>{t(error)}</Alert>}
        <PasswordField
          label={t('auth.newPassword')}
          autoComplete="new-password"
          placeholder={t('auth.newPasswordPlaceholder')}
          hint={t('auth.passwordHint')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password && t(fieldErrors.password)}
        />
        <PasswordField
          label={t('auth.confirmPassword')}
          autoComplete="new-password"
          placeholder={t('auth.confirmPlaceholder')}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm && t(fieldErrors.confirm)}
        />
        <button className="btn btn--primary btn--block btn--lg" disabled={busy}>
          {busy ? t('auth.working') : t('auth.setNewButton')}
        </button>
      </form>
    </AuthLayout>
  );
}
