// "Add lead" and "Edit lead". Only the name is required, so a new enquiry takes seconds.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapPin, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { MoneyField, PhoneField, TextAreaField, TextField } from '../../components/Fields.jsx';
import OptionChips from '../../components/OptionChips.jsx';
import { ChangedAlert } from '../../components/RecordNotes.jsx';
import { Button, Drawer, useToast } from '../../components/ui/index.js';
import { checkPhone } from '../../lib/countries.js';
import { errorKey } from '../../lib/authErrors.js';
import { emptyLeadForm, findDuplicate, leadToForm, validateLead } from '../../lib/leads.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { createLead, updateLead } from '../../lib/leadsApi.js';
import { FollowUpPicker } from './LeadBits.jsx';

/** onNewer(lead): someone else changed this lead while the form was open, and this is it now. */
export default function LeadForm({ open, lead, leads, today, onClose, onSaved, onNewer, onOpenLead }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const options = useCompanyOptions();
  const formId = useId();
  // The lead as it was when the panel opened (a background refresh must not wipe what is being typed).
  const leadRef = useRef(lead);
  leadRef.current = lead;
  const currency = company.currency;
  const isEdit = Boolean(lead);

  const [form, setForm] = useState(() => emptyLeadForm(company.country));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newer, setNewer] = useState(null); // the version someone else saved while this was open

  // Fresh form every time the panel opens.
  const leadId = lead?.id;
  useEffect(() => {
    if (!open) return;
    const current = leadRef.current;
    setForm(current ? leadToForm(current, currency, company.country) : emptyLeadForm(company.country));
    setErrors({});
    setSaving(false);
    setNewer(null);
  }, [open, leadId, currency, company.country]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const onInput = (key) => (e) => set(key, e.target.value);

  // Warn (without blocking) when this phone number is already saved on another lead.
  const duplicate = useMemo(() => {
    const checked = form.phone.trim() ? checkPhone(form.phoneCountry, form.phone) : null;
    return checked?.ok ? findDuplicate(leads, checked.e164, lead?.id) : null;
  }, [form.phone, form.phoneCountry, leads, lead]);

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateLead(form, currency, options.items);
    if (result.errors) {
      setErrors(result.errors);
      // Bring the first problem into view (helps on phones).
      requestAnimationFrame(() => {
        const el = document.querySelector('.sheet .field--error');
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el?.querySelector('input, textarea, select')?.focus({ preventScroll: true });
      });
      return;
    }
    setSaving(true);
    try {
      const saved = isEdit ? await updateLead(newer || lead, result.row) : await createLead(company.id, result.row);
      toast.success(t(isEdit ? 'leads.updated' : 'leads.added'));
      onSaved(saved, !isEdit);
    } catch (err) {
      setSaving(false);
      if (err.code === 'lead_changed') {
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
      title={isEdit ? t('leads.editTitle') : t('leads.add')}
      description={isEdit ? lead.name : t('leads.addHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {isEdit ? t('common.save') : t('leads.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form lead-form" onSubmit={submit} noValidate>
        {newer && <ChangedAlert key={newer.updated_at} name={lead.name} />}
        <TextField
          label={t('leads.fields.name')}
          icon={UserRound}
          placeholder={t('leads.fields.namePlaceholder')}
          maxLength={120}
          autoComplete="off"
          enterKeyHint="next"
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
            {t('leads.duplicate', { name: duplicate.name, stage: t(`stages.${duplicate.stage}`) })}{' '}
            <button type="button" className="link-btn link-btn--inline" onClick={() => onOpenLead(duplicate.id)}>
              {t('leads.openDuplicate')}
            </button>
          </Alert>
        )}
        <OptionChips kind="lead_source" label={t('leads.fields.source')} value={form.source} onChange={(v) => set('source', v)} error={err('source')} />
        <OptionChips kind="service" label={t('leads.fields.service')} value={form.service} onChange={(v) => set('service', v)} error={err('service')} allowClear />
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
        <FollowUpPicker
          id={`${formId}-follow`}
          label={t('leads.fields.followUp')}
          value={form.followUpOn}
          onChange={(v) => set('followUpOn', v)}
          today={today}
          error={err('followUpOn')}
        />
        <MoneyField
          label={t('leads.fields.value')}
          extra={optional}
          hint={t('leads.fields.valueHint')}
          currency={currency}
          value={form.value}
          onChange={onInput('value')}
          error={err('value')}
        />
        <TextAreaField
          label={t('leads.fields.notes')}
          extra={optional}
          placeholder={t('leads.fields.notesPlaceholder')}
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
