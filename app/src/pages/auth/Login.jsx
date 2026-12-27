import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { errorKey } from '../../lib/authErrors.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { PasswordField, TextField } from '../../components/Fields.jsx';
import AboutLinks from './AboutLinks.jsx';
import AuthLayout from './AuthLayout.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Login() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!email.trim()) errs.email = 'errors.required';
    else if (!EMAIL_RE.test(email.trim())) errs.email = 'errors.invalidEmail';
    if (!password) errs.password = 'errors.required';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(errorKey(error));
    // On success the app moves to the dashboard (or company setup) by itself.
  }

  return (
    <AuthLayout
      title={t('auth.signInTitle')}
      lead={t('auth.signInLead')}
      footer={
        <>
          {t('auth.noAccount')} <Link to="/signup">{t('auth.signUp')}</Link>
        </>
      }
      about={<AboutLinks />}
    >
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
          error={fieldErrors.email && t(fieldErrors.email)}
        />
        <PasswordField
          label={t('auth.password')}
          autoComplete="current-password"
          placeholder={t('auth.passwordPlaceholder')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password && t(fieldErrors.password)}
          extra={
            <Link className="field__link" to="/forgot-password">
              {t('auth.forgot')}
            </Link>
          }
        />
        <button className="btn btn--primary btn--block btn--lg" disabled={busy}>
          {busy ? t('auth.working') : t('auth.signIn')}
          {!busy && <ArrowRight size={18} className="flip-rtl" aria-hidden="true" />}
        </button>
      </form>
    </AuthLayout>
  );
}
