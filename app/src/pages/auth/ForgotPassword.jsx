import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { errorKey } from '../../lib/authErrors.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { TextField } from '../../components/Fields.jsx';
import AuthLayout from './AuthLayout.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ForgotPassword() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setFieldError(email.trim() ? 'errors.invalidEmail' : 'errors.required');
      return;
    }
    setFieldError(null);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) setError(errorKey(error));
    else setSent(true);
  }

  return (
    <AuthLayout
      title={t('auth.resetTitle')}
      lead={sent ? null : t('auth.resetLead')}
      footer={<Link to="/login">{t('auth.backToSignIn')}</Link>}
    >
      {sent ? (
        <Alert kind="success">{t('auth.resetSent', { email: email.trim() })}</Alert>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          {error && <Alert>{t(error)}</Alert>}
          <TextField
            label={t('auth.email')}
            icon={Mail}
            ltr
            type="email"
            autoComplete="email"
            placeholder={t('auth.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError && t(fieldError)}
          />
          <button className="btn btn--primary btn--block btn--lg" disabled={busy}>
            {busy ? t('auth.working') : t('auth.sendReset')}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
