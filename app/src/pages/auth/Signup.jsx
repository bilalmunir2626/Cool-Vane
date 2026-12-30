import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, MailCheck, User } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { errorKey } from '../../lib/authErrors.js';
import { checkPhone } from '../../lib/countries.js';
import { DEFAULT_COUNTRY, WEBSITE_URL } from '../../config.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { PasswordField, PhoneField, TextField } from '../../components/Fields.jsx';
import AuthLayout from './AuthLayout.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Checks every field and returns { fieldName: 'errors.key' } for the ones that are wrong.
export function validateSignup(form) {
  const errs = {};
  if (form.fullName.trim().length < 2) errs.fullName = 'errors.required';
  if (!form.phone.trim()) errs.phone = 'errors.required';
  else if (!checkPhone(form.phoneCountry, form.phone).ok) errs.phone = 'errors.invalidPhone';
  if (!form.email.trim()) errs.email = 'errors.required';
  else if (!EMAIL_RE.test(form.email.trim())) errs.email = 'errors.invalidEmail';
  if (!form.password) errs.password = 'errors.required';
  else if (form.password.length < 8) errs.password = 'errors.passwordShort';
  if (!form.confirm) errs.confirm = 'errors.required';
  else if (form.password && form.confirm !== form.password) errs.confirm = 'errors.passwordMismatch';
  return errs;
}

function LegalLine() {
  const { t, lang } = useI18n();
  if (!WEBSITE_URL) return null;
  const prefix = lang === 'ar' ? '/ar' : '';
  const links = {
    terms: (
      <a key="terms" href={`${WEBSITE_URL}${prefix}/terms/`} target="_blank" rel="noreferrer">
        {t('auth.terms')}
      </a>
    ),
    privacy: (
      <a key="privacy" href={`${WEBSITE_URL}${prefix}/privacy/`} target="_blank" rel="noreferrer">
        {t('auth.privacy')}
      </a>
    ),
  };
  return t('auth.legal')
    .split(/(\{terms\}|\{privacy\})/)
    .map((part) => (part === '{terms}' ? links.terms : part === '{privacy}' ? links.privacy : part));
}

export default function Signup() {
  const { t } = useI18n();
  const [form, setForm] = useState({
    fullName: '',
    phoneCountry: DEFAULT_COUNTRY,
    phone: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sentTo, setSentTo] = useState(null);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((errs) => (errs[key] ? { ...errs, [key]: undefined } : errs));
  };
  const update = (key) => (e) => set(key, e.target.value);
  const err = (key) => fieldErrors[key] && t(fieldErrors[key]);

  async function submit(e) {
    e.preventDefault();
    const errs = validateSignup(form);
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    const phone = checkPhone(form.phoneCountry, form.phone);
    setBusy(true);
    setError(null);
    const email = form.email.trim();
    const { data, error } = await supabase.auth.signUp({
      email,
      password: form.password,
      options: {
        data: {
          full_name: form.fullName.trim(),
          phone: phone.e164,
          phone_country: phone.country,
        },
        emailRedirectTo: `${window.location.origin}/`,
      },
    });
    setBusy(false);
    if (error) {
      setError(errorKey(error));
      return;
    }
    // Supabase returns a user with no identities when the email is already registered.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setError('errors.userExists');
      return;
    }
    // With email confirmation on there is no session yet: ask the user to check their inbox.
    // With it off, the app signs in and moves to company setup by itself.
    if (!data.session) setSentTo(email);
  }

  if (sentTo) {
    return (
      <AuthLayout
        title={t('auth.checkEmailTitle')}
        footer={<Link to="/login">{t('auth.backToSignIn')}</Link>}
      >
        <div className="notice">
          <MailCheck size={22} aria-hidden="true" />
          <p>{t('auth.checkEmailText', { email: sentTo })}</p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t('auth.signUpTitle')}
      lead={t('auth.signUpLead')}
      footer={
        <>
          {t('auth.haveAccount')} <Link to="/login">{t('auth.signIn')}</Link>
        </>
      }
      legal={<LegalLine />}
    >
      <form className="form" onSubmit={submit} noValidate>
        {error && <Alert>{t(error)}</Alert>}
        <TextField
          label={t('auth.fullName')}
          icon={User}
          autoComplete="name"
          maxLength={120}
          placeholder={t('auth.namePlaceholder')}
          value={form.fullName}
          onChange={update('fullName')}
          error={err('fullName')}
        />
        <PhoneField
          label={t('auth.phone')}
          country={form.phoneCountry}
          onCountryChange={(c) => set('phoneCountry', c)}
          value={form.phone}
          onChange={update('phone')}
          error={err('phone')}
        />
        <TextField
          label={t('auth.email')}
          icon={Mail}
          ltr
          type="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={form.email}
          onChange={update('email')}
          error={err('email')}
        />
        <PasswordField
          label={t('auth.password')}
          autoComplete="new-password"
          placeholder={t('auth.newPasswordPlaceholder')}
          value={form.password}
          onChange={update('password')}
          error={err('password')}
          hint={t('auth.passwordHint')}
        />
        <PasswordField
          label={t('auth.confirmPassword')}
          autoComplete="new-password"
          placeholder={t('auth.confirmPlaceholder')}
          value={form.confirm}
          onChange={update('confirm')}
          error={err('confirm')}
        />
        <button className="btn btn--primary btn--block btn--lg" disabled={busy}>
          {busy ? t('auth.working') : t('auth.signUp')}
          {!busy && <ArrowRight size={18} className="flip-rtl" aria-hidden="true" />}
        </button>
        <p className="auth-form__legal">{t('auth.invited')}</p>
      </form>
    </AuthLayout>
  );
}
