// "Add customer" and "Edit customer". Only the name is required.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapPin, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { PhoneField, TextAreaField, TextField } from '../../components/Fields.jsx';
import { ChangedAlert } from '../../components/RecordNotes.jsx';
import { Button, Drawer, useToast } from '../../components/ui/index.js';
import { checkPhone } from '../../lib/countries.js';
import { errorKey } from '../../lib/authErrors.js';
import { customerToForm, emptyCustomerForm, findCustomerByPhone, validateCustomer } from '../../lib/jobs.js';
import { createCustomer, updateCustomer } from '../../lib/jobsApi.js';

/** onNewer(customer): someone else changed this customer while the form was open, and this is how it is now. */
export default function CustomerForm({ open, customer, customers, onClose, onSaved, onNewer, onOpenCustomer }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const formId = useId();
  const customerRef = useRef(customer);
  customerRef.current = customer;
  const isEdit = Boolean(customer);

  const [form, setForm] = useState(() => emptyCustomerForm(company.country));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newer, setNewer] = useState(null); // the version someone else saved while this was open

  const customerId = customer?.id;
  useEffect(() => {
    if (!open) return;
    const current = customerRef.current;
    setForm(current ? customerToForm(current, company.country) : emptyCustomerForm(company.country));
    setErrors({});
    setSaving(false);
    setNewer(null);
  }, [open, customerId, company.country]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const onInput = (key) => (e) => set(key, e.target.value);

  const duplicate = useMemo(() => {
    const checked = form.phone.trim() ? checkPhone(form.phoneCountry, form.phone) : null;
    return checked?.ok ? findCustomerByPhone(customers, checked.e164, customer?.id) : null;
  }, [form.phone, form.phoneCountry, customers, customer]);

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateCustomer(form);
    if (result.errors) {
      setErrors(result.errors);
      requestAnimationFrame(() => {
        const el = document.querySelector('.sheet .field--error');
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el?.querySelector('input, textarea, select')?.focus({ preventScroll: true });
      });
      return;
    }
    setSaving(true);
    try {
      const saved = isEdit ? await updateCustomer(newer || customer, result.row) : await createCustomer(company.id, result.row);
      toast.success(t(isEdit ? 'customers.updated' : 'customers.added'));
      onSaved(saved, !isEdit);
    } catch (err) {
      setSaving(false);
      if (err.code === 'customer_changed') {
        setNewer(err.fresh);
        onNewer(err.fresh);
      } else toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const err = (key) => errors[key] && t(errors[key]);

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={isEdit ? t('customers.editTitle') : t('customers.add')}
      description={isEdit ? customer.name : t('customers.addHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {isEdit ? t('common.save') : t('customers.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        {newer && <ChangedAlert key={newer.updated_at} name={customer.name} />}
        <TextField
          label={t('customers.fields.name')}
          icon={UserRound}
          placeholder={t('leads.fields.namePlaceholder')}
          maxLength={120}
          autoComplete="off"
          value={form.name}
          onChange={onInput('name')}
          error={err('name')}
          data-autofocus
        />
        <PhoneField
          label={t('leads.fields.phone')}
          extra={optional}
          country={form.phoneCountry}
          onCountryChange={(c) => set('phoneCountry', c)}
          value={form.phone}
          onChange={onInput('phone')}
          error={err('phone')}
        />
        {duplicate && (
          <Alert kind="info">
            {t('customers.duplicate', { name: duplicate.name })}{' '}
            <button type="button" className="link-btn link-btn--inline" onClick={() => onOpenCustomer(duplicate.id)}>
              {t('leads.openDuplicate')}
            </button>
          </Alert>
        )}
        <TextField
          label={t('leads.fields.area')}
          extra={optional}
          icon={MapPin}
          placeholder={t('leads.fields.areaPlaceholder')}
          maxLength={120}
          autoComplete="off"
          value={form.area}
          onChange={onInput('area')}
          error={err('area')}
        />
        <TextAreaField
          label={t('customers.fields.address')}
          extra={optional}
          placeholder={t('customers.fields.addressPlaceholder')}
          maxLength={500}
          rows={2}
          value={form.address}
          onChange={onInput('address')}
          error={err('address')}
        />
        <TextAreaField
          label={t('leads.fields.notes')}
          extra={optional}
          placeholder={t('customers.fields.notesPlaceholder')}
          maxLength={2000}
          rows={3}
          value={form.notes}
          onChange={onInput('notes')}
          error={err('notes')}
        />
      </form>
    </Drawer>
  );
}
