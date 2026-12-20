import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { errorKey } from '../lib/authErrors.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Alert, Field, PageHeader } from '../components/Ui.jsx';
import { CountrySelect, CurrencySelect, TimeZoneSelect } from '../components/Fields.jsx';
import { DEFAULT_TIME_ZONE, timeZoneForCountry } from '../lib/time.js';
import { Button, Segmented, useToast } from '../components/ui/index.js';
import OptionsSettings from './OptionsSettings.jsx';
import InvoiceSettings from './InvoiceSettings.jsx';

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const { company, role, user, reloadMembership } = useAuth();
  const canEdit = role === 'owner' || role === 'admin';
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
    const { error } = await supabase
      .from('companies')
      .update({ name: form.name.trim(), country: form.country, currency: form.currency, timezone: form.timezone })
      .eq('id', company.id);
    if (error) {
      setStatus({ saving: false, error: null });
      toast.error(t('toast.saveFailed'), t(errorKey(error)));
      return;
    }
    await reloadMembership();
    setStatus({ saving: false, error: null });
    toast.success(t('toast.saved'));
  }

  return (
    <>
      <PageHeader title={t('nav.settings')} />

      <div className="stack">
        <form className="panel form" onSubmit={save}>
          <div className="panel__head">
            <h2 className="panel__title">{t('settings.company')}</h2>
          </div>
          {!canEdit && <Alert kind="info">{t('settings.companyHint')}</Alert>}
          {status.error && <Alert>{t(status.error)}</Alert>}

          <Field label={t('setup.companyName')} htmlFor="s-name">
            <input id="s-name" className="input" value={form.name} onChange={update('name')} disabled={!canEdit} maxLength={120} />
          </Field>
          <div className="form__row">
            <CountrySelect id="s-country" label={t('setup.country')} value={form.country} onChange={changeCountry} disabled={!canEdit} />
            <CurrencySelect
              id="s-currency"
              label={t('setup.currency')}
              hint={t('settings.currencyWarning')}
              value={form.currency}
              onChange={update('currency')}
              disabled={!canEdit}
            />
          </div>
          <TimeZoneSelect id="s-timezone" label={t('setup.timezone')} value={form.timezone} onChange={update('timezone')} disabled={!canEdit} />
          {canEdit && (
            <div className="form__actions">
              <Button type="submit" loading={status.saving}>
                {t('common.save')}
              </Button>
            </div>
          )}
        </form>

        {/* Technicians do not handle leads, so they do not need this. */}
        {role !== 'technician' && <OptionsSettings />}

        {/* What is printed on every invoice, and the VAT rate. Technicians do not see invoices. */}
        {role !== 'technician' && <InvoiceSettings />}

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

        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">{t('settings.account')}</h2>
          </div>
          <dl className="ledger ledger--plain">
            <div className="ledger__row">
              <dt>{t('settings.signedInAs')}</dt>
              <dd dir="ltr">{user?.email}</dd>
            </div>
            <div className="ledger__row">
              <dt>{t('settings.role')}</dt>
              <dd>{t(`roles.${role || 'office'}`)}</dd>
            </div>
          </dl>
        </section>
      </div>
    </>
  );
}
