import { useState } from 'react';
import { Building2, LogOut, User } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { errorKey } from '../lib/authErrors.js';
import { currencyOfCountry } from '../lib/countries.js';
import { CURRENCIES } from '../lib/money.js';
import { DEFAULT_COUNTRY } from '../config.js';
import { timeZoneForCountry } from '../lib/time.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Alert } from '../components/Ui.jsx';
import { CountrySelect, CurrencySelect, TextField, TimeZoneSelect } from '../components/Fields.jsx';
import AuthLayout from './auth/AuthLayout.jsx';

// The currency we suggest for a country (only if the app offers it).
function suggestedCurrency(country, fallback) {
  const c = currencyOfCountry(country);
  return c && CURRENCIES[c] ? c : fallback;
}

export default function Setup() {
  const { t } = useI18n();
  const { user, reloadMembership, signOut } = useAuth();
  const meta = user?.user_metadata || {};
  const startCountry = meta.phone_country || DEFAULT_COUNTRY;
  const [form, setForm] = useState({
    name: '',
    fullName: meta.full_name || '',
    country: startCountry,
    currency: suggestedCurrency(startCountry, 'KWD'),
    timezone: timeZoneForCountry(startCountry),
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const update = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((errs) => ({ ...errs, [key]: undefined }));
  };

  // Picking a country also picks its currency and time zone (both can still be changed).
  function changeCountry(e) {
    const country = e.target.value;
    setForm((f) => ({
      ...f,
      country,
      currency: suggestedCurrency(country, f.currency),
      timezone: timeZoneForCountry(country, f.timezone),
    }));
  }

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'errors.required';
    if (form.fullName.trim().length < 2) errs.fullName = 'errors.required';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('create_company', {
      p_name: form.name.trim(),
      p_country: form.country,
      p_currency: form.currency,
      p_full_name: form.fullName.trim(),
      p_phone: meta.phone || null,
      p_timezone: form.timezone,
    });
    if (error && !String(error.message).includes('already_has_company')) {
      setBusy(false);
      setError(errorKey(error));
      return;
    }
    await reloadMembership();
  }

  return (
    <AuthLayout
      title={t('setup.title')}
      lead={t('setup.lead')}
      footer={
        <button type="button" className="link-btn" onClick={signOut}>
          <LogOut size={15} className="flip-rtl" aria-hidden="true" /> {t('common.signOut')}
        </button>
      }
    >
      <form className="form" onSubmit={submit} noValidate>
        {error && <Alert>{t(error)}</Alert>}
        <TextField
          label={t('setup.companyName')}
          icon={Building2}
          maxLength={120}
          placeholder={t('setup.companyNamePlaceholder')}
          value={form.name}
          onChange={update('name')}
          error={fieldErrors.name && t(fieldErrors.name)}
        />
        <TextField
          label={t('setup.yourName')}
          icon={User}
          autoComplete="name"
          maxLength={120}
          value={form.fullName}
          onChange={update('fullName')}
          error={fieldErrors.fullName && t(fieldErrors.fullName)}
        />
        <CountrySelect label={t('setup.country')} value={form.country} onChange={changeCountry} />
        <CurrencySelect label={t('setup.currency')} hint={t('setup.currencyHint')} value={form.currency} onChange={update('currency')} />
        <TimeZoneSelect label={t('setup.timezone')} value={form.timezone} onChange={update('timezone')} />
        <button className="btn btn--cta btn--block btn--lg" disabled={busy}>
          {busy ? t('auth.working') : t('setup.create')}
        </button>
        <p className="auth-form__legal">{t('auth.invited')}</p>
      </form>
    </AuthLayout>
  );
}
