// Settings. Everyone: the language and their own account. The owner and admins: also the company and the team.
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { errorKey } from '../lib/authErrors.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Alert, Field, PageHeader } from '../components/Ui.jsx';
import { CountrySelect, CurrencySelect, TimeZoneSelect } from '../components/Fields.jsx';
import { DEFAULT_TIME_ZONE, timeZoneForCountry } from '../lib/time.js';
import { useTeam } from '../lib/useTeam.js';
import { Badge, Button, Segmented, useToast } from '../components/ui/index.js';
import AlertSettings from '../components/alerts/AlertSettings.jsx';
import PhoneSettings from '../components/install/PhoneSettings.jsx';
import AccountSettings from './AccountSettings.jsx';
import OptionsSettings from './OptionsSettings.jsx';
import InvoiceSettings from './InvoiceSettings.jsx';
import MonthSettings from './MonthSettings.jsx';

function CompanySettings() {
  const { t } = useI18n();
  const { company, reloadMembership } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState({ name: '', country: 'KW', currency: 'KWD', timezone: DEFAULT_TIME_ZONE });
  const [status, setStatus] = useState({ saving: false, error: null });

  useEffect(() => {
    if (company) {
      setForm({
        name: company.name,
        country: company.country,
        currency: company.currency,
        timezone: company.timezone || DEFAULT_TIME_ZONE,
      });
    }
  }, [company]);

  const update = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setStatus({ saving: false, error: null });
  };

  // A new country also suggests its time zone (it can still be changed).
  function changeCountry(e) {
    const country = e.target.value;
    setForm((f) => ({ ...f, country, timezone: timeZoneForCountry(country, f.timezone) }));
    setStatus({ saving: false, error: null });
  }

  async function save(e) {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setStatus({ saving: false, error: 'errors.required' });
      return;
    }
    setStatus({ saving: true, error: null });
    const { data, error } = await supabase
      .from('companies')
      .update({ name: form.name.trim(), country: form.country, currency: form.currency, timezone: form.timezone })
      .eq('id', company.id)
      .select('id')
      .maybeSingle();
    // No error and no row back: this person may not change the company (any more).
    if (error || !data) {
      setStatus({ saving: false, error: null });
      toast.error(t('toast.saveFailed'), t(error ? errorKey(error) : 'errors.notAllowed'));
      return;
    }
    await reloadMembership();
    setStatus({ saving: false, error: null });
    toast.success(t('toast.saved'));
  }

  return (
    <form className="panel form" onSubmit={save}>
      <div className="panel__head">
        <h2 className="panel__title">{t('settings.company')}</h2>
      </div>
      {status.error && <Alert>{t(status.error)}</Alert>}

      <Field label={t('setup.companyName')} htmlFor="s-name">
        <input id="s-name" className="input" value={form.name} onChange={update('name')} maxLength={120} />
      </Field>
      <div className="form__row">
        <CountrySelect id="s-country" label={t('setup.country')} value={form.country} onChange={changeCountry} />
        <CurrencySelect
          id="s-currency"
          label={t('setup.currency')}
          hint={t('settings.currencyWarning')}
          value={form.currency}
          onChange={update('currency')}
        />
      </div>
      <TimeZoneSelect id="s-timezone" label={t('setup.timezone')} value={form.timezone} onChange={update('timezone')} />
      <div className="form__actions">
        <Button type="submit" loading={status.saving}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

/** The way to the Team page, and how many people still have to open their invitation. */
function TeamSettings() {
  const { t } = useI18n();
  const { invites } = useTeam();
  const waiting = invites.filter((i) => i.kind === 'invite').length;
  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">{t('team.title')}</h2>
        {waiting > 0 && <Badge tone="amber">{t('team.settings.waiting', { count: waiting })}</Badge>}
      </div>
      <p className="panel__lead">{t('team.settings.text')}</p>
      <Button variant="secondary" to="/settings/team" iconEnd={ArrowRight}>
        {t('team.settings.manage')}
      </Button>
    </section>
  );
}

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const { isAdmin } = useAuth();
  return (
    <>
      <PageHeader title={t('nav.settings')} />

      <div className="stack">
        {isAdmin && (
          <>
            <CompanySettings />
            <TeamSettings />
            {/* The day the month starts, and how salaries are paid */}
            <MonthSettings />
            <OptionsSettings />
            {/* What is printed on every invoice, and the VAT rate */}
            <InvoiceSettings />
          </>
        )}

        {/* Everyone switches their own notifications on and off */}
        <AlertSettings />

        <section className="panel form">
          <div className="panel__head">
            <h2 className="panel__title">{t('lang.label')}</h2>
          </div>
          <Segmented
            label={t('lang.label')}
            value={lang}
            onChange={setLang}
            options={[
              { value: 'en', label: t('lang.en'), lang: 'en' },
              { value: 'ar', label: t('lang.ar'), lang: 'ar' },
            ]}
          />
        </section>

        {/* Phones and tablets: the app on the home screen */}
        <PhoneSettings />

        <AccountSettings />
      </div>
    </>
  );
}
