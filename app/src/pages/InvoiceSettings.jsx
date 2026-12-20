// Settings > Invoices: what is printed on every invoice (logo, address, VAT number, bank details) and the VAT rate.
import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Alert } from '../components/Ui.jsx';
import { SelectField, TextAreaField, TextField } from '../components/Fields.jsx';
import { Button, Skeleton, useToast } from '../components/ui/index.js';
import { errorKey } from '../lib/authErrors.js';
import { settingsToForm, validateSettings } from '../lib/invoices.js';
import { fetchInvoiceSettings, logoUrl, removeLogo, saveInvoiceSettings, uploadLogo } from '../lib/invoicesApi.js';
import { checkLogoFile, prepareLogo } from '../lib/logo.js';
import { useDaysLabel } from './invoices/InvoiceBits.jsx';
import '../styles/invoices.css';

const DAY_CHOICES = [0, 7, 14, 15, 30, 45, 60, 90];

/** The logo printed at the top of every invoice. Saved right away when picked (no Save button needed). */
function LogoField({ path, canEdit, onChange }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const inputRef = useRef(null);
  const labelId = useId();
  const [busy, setBusy] = useState(null); // 'upload' | 'remove' | null
  const [broken, setBroken] = useState(false);
  const url = logoUrl(path);

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still works
    if (!file) return;
    const problem = checkLogoFile(file);
    if (problem) return toast.error(t('invoices.logo.failed'), t(problem));
    setBusy('upload');
    try {
      const blob = await prepareLogo(file);
      const saved = await uploadLogo(company.id, blob, path);
      setBroken(false);
      onChange(saved.invoice_logo);
      toast.success(t('invoices.logo.saved'));
    } catch (err) {
      const key = typeof err?.message === 'string' && err.message.startsWith('invoices.logo.') ? err.message : errorKey(err);
      toast.error(t('invoices.logo.failed'), t(key));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy('remove');
    try {
      await removeLogo(company.id, path);
      onChange(null);
      toast.success(t('invoices.logo.removed'));
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="field logo-field" role="group" aria-labelledby={labelId}>
      <div className="field__top">
        <span className="field__label" id={labelId}>
          {t('invoices.logo.label')}
        </span>
        <span className="field__optional">{t('leads.fields.optional')}</span>
      </div>
      <div className="logo-field__row">
        <div className={`logo-field__preview${url && !broken ? ' has-logo' : ''}`}>
          {url && !broken ? (
            <img src={url} alt={t('invoices.logo.alt', { name: company.name })} onError={() => setBroken(true)} />
          ) : (
            <span className="logo-field__empty">{t(broken ? 'invoices.logo.broken' : 'invoices.logo.none')}</span>
          )}
        </div>
        {canEdit && (
          <div className="logo-field__actions">
            <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
            <Button variant="secondary" size="sm" icon={ImagePlus} loading={busy === 'upload'} disabled={Boolean(busy)} onClick={() => inputRef.current?.click()}>
              {t(path ? 'invoices.logo.replace' : 'invoices.logo.upload')}
            </Button>
            {path && (
              <Button variant="ghost" size="sm" className="btn--danger-text" icon={Trash2} loading={busy === 'remove'} disabled={Boolean(busy)} onClick={remove}>
                {t('invoices.logo.remove')}
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="field__hint">{t('invoices.logo.hint')}</p>
    </div>
  );
}

export default function InvoiceSettings() {
  const { t } = useI18n();
  const daysLabel = useDaysLabel();
  const { company, role } = useAuth();
  const toast = useToast();
  const canEdit = role === 'owner' || role === 'admin';
  const [form, setForm] = useState(null);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [logo, setLogo] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchInvoiceSettings(company.id)
      .then((s) => {
        if (!alive) return;
        setForm(settingsToForm(s));
        setLogo(s.invoice_logo || null);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [company.id]);

  const set = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((x) => (x[key] ? { ...x, [key]: undefined } : x));
  };

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateSettings(form);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      const saved = await saveInvoiceSettings(company.id, result.row);
      setForm(settingsToForm(saved));
      toast.success(t('toast.saved'));
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    } finally {
      setSaving(false);
    }
  }

  const err = (key) => errors[key] && t(errors[key]);
  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const days = form ? Number(form.paymentDays) : 0;
  const dayOptions = [...new Set([...DAY_CHOICES, Number.isFinite(days) ? days : 0])]
    .sort((a, b) => a - b)
    .map((d) => ({ value: String(d), label: d === 0 ? t('invoices.form.onReceipt') : t('invoices.form.inDays', { days: daysLabel(d) }) }));

  return (
    <form className="panel form" onSubmit={save} noValidate>
      <div className="panel__head">
        <h2 className="panel__title">{t('invoices.settings.title')}</h2>
      </div>
      <p className="panel__intro muted">{t('invoices.settings.text')}</p>
      {!canEdit && <Alert kind="info">{t('settings.companyHint')}</Alert>}
      {failed && <Alert>{t('invoices.settings.loadFailed')}</Alert>}
      {!form && !failed && (
        <div className="stack" aria-hidden="true" style={{ gap: 14 }}>
          <Skeleton width="60%" height={40} radius={8} />
          <Skeleton width="100%" height={40} radius={8} />
          <Skeleton width="100%" height={70} radius={8} />
        </div>
      )}
      {form && (
        <>
          <LogoField path={logo} canEdit={canEdit} onChange={setLogo} />
          <div className="form__row">
            <TextField
              label={t('invoices.settings.vatRate')}
              hint={t('invoices.settings.vatRateHint')}
              inputMode="decimal"
              dir="ltr"
              placeholder="0"
              maxLength={6}
              value={form.vatRate}
              onChange={set('vatRate')}
              error={err('vatRate')}
              disabled={!canEdit}
            />
            <TextField
              label={t('invoices.settings.vatNumber')}
              extra={optional}
              hint={t('invoices.settings.vatNumberHint')}
              ltr
              maxLength={30}
              autoComplete="off"
              value={form.vatNumber}
              onChange={set('vatNumber')}
              error={err('vatNumber')}
              disabled={!canEdit}
            />
          </div>
          <SelectField
            label={t('invoices.settings.paymentDays')}
            hint={t('invoices.settings.paymentDaysHint')}
            options={dayOptions}
            value={String(days)}
            onChange={set('paymentDays')}
            error={err('paymentDays')}
            disabled={!canEdit}
          />
          <TextAreaField
            label={t('invoices.settings.address')}
            extra={optional}
            placeholder={t('invoices.settings.addressPlaceholder')}
            maxLength={300}
            rows={2}
            value={form.address}
            onChange={set('address')}
            error={err('address')}
            disabled={!canEdit}
          />
          <div className="form__row">
            <TextField
              label={t('invoices.settings.phone')}
              extra={optional}
              ltr
              maxLength={60}
              autoComplete="off"
              placeholder="+965 2222 3333"
              value={form.phone}
              onChange={set('phone')}
              error={err('phone')}
              disabled={!canEdit}
            />
            <TextField
              label={t('auth.email')}
              extra={optional}
              ltr
              type="email"
              maxLength={120}
              autoComplete="off"
              placeholder={t('auth.emailPlaceholder')}
              value={form.email}
              onChange={set('email')}
              error={err('email')}
              disabled={!canEdit}
            />
          </div>
          <TextAreaField
            label={t('invoices.settings.footer')}
            extra={optional}
            hint={t('invoices.settings.footerHint')}
            placeholder={t('invoices.settings.footerPlaceholder')}
            maxLength={1000}
            rows={3}
            value={form.footer}
            onChange={set('footer')}
            error={err('footer')}
            disabled={!canEdit}
          />
          {canEdit && (
            <div className="form__actions">
              <Button type="submit" loading={saving}>
                {t('common.save')}
              </Button>
            </div>
          )}
        </>
      )}
    </form>
  );
}
