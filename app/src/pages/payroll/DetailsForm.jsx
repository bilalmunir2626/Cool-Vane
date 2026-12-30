// Name, phone, job title, and whether the person is sent to jobs. The same person everywhere in the app.
import { useEffect, useId, useState } from 'react';
import { BriefcaseBusiness, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PhoneField, TextField } from '../../components/Fields.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { MAX_JOB_TITLE } from '../../lib/payroll.js';
import { isTechnician, nextColor, staffToForm, validateStaff } from '../../lib/staff.js';
import { showFirstError } from './PayrollBits.jsx';

/** onSave(id, row) returns true when saved, or the key of a message about the name. */
export default function DetailsForm({ open, person, team, onClose, onSave }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const formId = useId();
  const switchId = useId();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const id = person?.id;
  useEffect(() => {
    if (!open || !person) return;
    setForm({ ...staffToForm(person, company.country), jobTitle: person.job_title || '', isTechnician: isTechnician(person) });
    setErrors({});
    setSaving(false);
  }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person || !form) return null;

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const err = (key) => errors[key] && t(errors[key]);

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const checked = validateStaff(form, team, person.id);
    if (checked.errors) {
      setErrors(checked.errors);
      showFirstError();
      return;
    }
    const row = { ...checked.row, job_title: form.jobTitle.trim().replace(/\s+/g, ' ') || null };
    if (form.isTechnician !== isTechnician(person)) {
      row.is_technician = form.isTechnician;
      // New on the calendar: a colour that is easy to tell apart.
      if (form.isTechnician) Object.assign(row, { active: true, color: nextColor(team.filter(isTechnician)) });
    }
    setSaving(true);
    const saved = await onSave(person.id, row);
    if (saved === true) return;
    setSaving(false);
    if (typeof saved === 'string') {
      setErrors({ name: saved });
      showFirstError();
    }
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t('payroll.details.edit')}
      description={person.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <TextField label={t('staff.name')} icon={UserRound} maxLength={80} autoComplete="off" value={form.name} onChange={(e) => set('name', e.target.value)} error={err('name')} data-autofocus />
        <PhoneField
          label={t('leads.fields.phone')}
          extra={optional}
          country={form.phoneCountry}
          onCountryChange={(c) => set('phoneCountry', c)}
          value={form.phone}
          onChange={(e) => set('phone', e.target.value)}
          error={err('phone')}
        />
        <TextField
          label={t('payroll.form.jobTitle')}
          extra={optional}
          icon={BriefcaseBusiness}
          placeholder={t('payroll.form.jobTitlePlaceholder')}
          maxLength={MAX_JOB_TITLE}
          autoComplete="off"
          value={form.jobTitle}
          onChange={(e) => set('jobTitle', e.target.value)}
        />
        <div className="part-switch-row">
          <span className="part-switch-row__text">
            <label className="field__label" htmlFor={switchId}>
              {t('payroll.form.technician')}
            </label>
            <span className="field__hint">{t('payroll.form.technicianHint')}</span>
          </span>
          <label className="switch">
            <input id={switchId} type="checkbox" role="switch" checked={form.isTechnician} onChange={(e) => set('isTechnician', e.target.checked)} />
            <span className="switch__track" aria-hidden="true">
              <span className="switch__thumb" />
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
