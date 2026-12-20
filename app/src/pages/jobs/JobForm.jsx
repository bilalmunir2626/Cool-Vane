// "New job" and "Edit job": customer, what to do, when, and the money (charge, parts, profit).
// The customer (when new), the job and its parts are saved together: all or nothing.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapPin, Plus, Search, UserRound, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { DateField, MoneyField, PhoneField, TextAreaField, TextField } from '../../components/Fields.jsx';
import OptionChips from '../../components/OptionChips.jsx';
import ScheduleFields from '../../components/ScheduleFields.jsx';
import { Button, Drawer, Segmented, useToast } from '../../components/ui/index.js';
import { checkPhone, formatPhone } from '../../lib/countries.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney } from '../../lib/money.js';
import { clashesWith } from '../../lib/dispatch.js';
import { activeInvoice, invoiceNumber } from '../../lib/invoices.js';
import {
  customerFormFromLead,
  emptyCustomerForm,
  emptyJobForm,
  emptyPart,
  findCustomerByPhone,
  formTotals,
  jobFormFromLead,
  jobToForm,
  pickCustomers,
  validateCustomer,
  validateJob,
} from '../../lib/jobs.js';
import { saveJob } from '../../lib/jobsApi.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useStaff } from '../../lib/useStaff.js';
import { ProfitBox, StatusPicker } from './JobBits.jsx';

export function CustomerCard({ customer, onChange }) {
  const { t } = useI18n();
  return (
    <div className="picked-customer">
      <span className="picked-customer__icon" aria-hidden="true">
        <UserRound size={18} strokeWidth={1.8} />
      </span>
      <span className="picked-customer__text">
        <span className="cell-strong">{customer.name}</span>
        <span className="picked-customer__meta">
          {customer.phone && <bdi dir="ltr">{formatPhone(customer.phone)}</bdi>}
          {customer.phone && customer.area && ' · '}
          {customer.area}
        </span>
      </span>
      {onChange && (
        <button type="button" className="link-btn picked-customer__change" onClick={onChange}>
          {t('jobs.form.changeCustomer')}
        </button>
      )}
    </div>
  );
}

/** Search existing customers by name, phone or area; tap one to pick it. */
export function CustomerSearch({ customers, onPick, error }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const results = useMemo(() => pickCustomers(customers, query), [customers, query]);
  const inputId = useId();
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label className="field__label" htmlFor={inputId}>
        {t('jobs.form.findCustomer')}
      </label>
      <div className="control control--icon">
        <Search className="control__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
        <input
          id={inputId}
          className="input"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t('jobs.form.findPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-autofocus
        />
      </div>
      {results.length > 0 ? (
        <ul className="pick-list" aria-label={t('jobs.form.findCustomer')}>
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" className="pick-list__item" onClick={() => onPick(c)}>
                <span className="cell-strong">{c.name}</span>
                <span className="pick-list__meta">
                  {c.phone && <bdi dir="ltr">{formatPhone(c.phone)}</bdi>}
                  {c.phone && c.area && ' · '}
                  {c.area}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="field__hint">{customers.length ? t('jobs.form.noCustomerMatch') : t('jobs.form.noCustomersYet')}</p>
      )}
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

/** Parts used on the job: name, how many, cost of one. Line totals update while typing. */
function PartsEditor({ parts, lines, errors, currency, onChange }) {
  const { t, lang } = useI18n();
  const update = (key, field, value) => onChange(parts.map((p) => (p.key === key ? { ...p, [field]: value } : p)));
  const remove = (key) => onChange(parts.filter((p) => p.key !== key));
  const add = () => {
    onChange([...parts, emptyPart()]);
    // Put the cursor in the new line's name.
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll('.sheet .part-row');
      rows[rows.length - 1]?.querySelector('input')?.focus();
    });
  };
  return (
    <div className="field">
      <div className="field__top">
        <span className="field__label">{t('jobs.form.parts')}</span>
        <span className="field__optional">{t('leads.fields.optional')}</span>
      </div>
      {parts.length > 0 && (
        <ul className="parts">
          {parts.map((p, i) => {
            const e = errors[p.key] || {};
            return (
              <li key={p.key} className={`part-row${Object.keys(e).length ? ' field--error' : ''}`}>
                <input
                  className="input part-row__name"
                  placeholder={t('jobs.form.partName')}
                  aria-label={`${t('jobs.form.partName')} ${i + 1}`}
                  aria-invalid={e.name ? 'true' : undefined}
                  maxLength={120}
                  value={p.name}
                  onChange={(ev) => update(p.key, 'name', ev.target.value)}
                />
                <label className="part-row__qty">
                  <span className="part-row__tag">{t('jobs.form.qty')}</span>
                  <input
                    className="input num"
                    inputMode="decimal"
                    dir="ltr"
                    aria-invalid={e.quantity ? 'true' : undefined}
                    value={p.quantity}
                    onChange={(ev) => update(p.key, 'quantity', ev.target.value)}
                  />
                </label>
                <label className="part-row__cost">
                  <span className="part-row__tag">{t('jobs.form.unitCost', { currency })}</span>
                  <input
                    className="input num"
                    inputMode="decimal"
                    dir="ltr"
                    placeholder="0"
                    aria-invalid={e.unitCost ? 'true' : undefined}
                    value={p.unitCost}
                    onChange={(ev) => update(p.key, 'unitCost', ev.target.value)}
                  />
                </label>
                <span className="part-row__total num" aria-label={t('jobs.form.lineTotal')}>
                  <bdi>{formatMoney(lines[i] || 0, currency, lang)}</bdi>
                </span>
                <button type="button" className="icon-btn part-row__remove" onClick={() => remove(p.key)} aria-label={t('jobs.form.removePart')}>
                  <X size={17} aria-hidden="true" />
                </button>
                {Object.keys(e).length > 0 && (
                  <p className="field__error part-row__error">{t(e.name || e.quantity || e.unitCost)}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="secondary" size="sm" icon={Plus} onClick={add} className="parts__add">
        {t('jobs.form.addPart')}
      </Button>
    </div>
  );
}

/**
 * preset (new jobs only): { lead } to start from a lead, { customerId } for a known customer,
 * and/or { schedule: { scheduledOn, startTime, technicianId } } from a free slot on the calendar.
 * otherJobs: jobs already loaded, to warn when the technician is busy at that time.
 */
export default function JobForm({ open, job, parts, preset, customers, today, onClose, onSaved, otherJobs = [] }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const options = useCompanyOptions();
  const staff = useStaff();
  const formId = useId();
  const statusLabelId = useId();
  const currency = company.currency;
  const isEdit = Boolean(job);
  // A job with an invoice follows the invoice: customer, status and charge are changed on the invoice.
  const invoice = isEdit ? activeInvoice(job) : null;
  const invoiceNo = invoice ? invoiceNumber(invoice.number) : '';

  // What the panel opened with (a background refresh must not wipe what is being typed).
  const openedWith = useRef({ job, parts, preset, customers });
  openedWith.current = { job, parts, preset, customers };

  const [mode, setMode] = useState('existing'); // existing | new customer
  const [customerId, setCustomerId] = useState(null);
  const [customerForm, setCustomerForm] = useState(() => emptyCustomerForm(company.country));
  const [form, setForm] = useState(() => emptyJobForm(today));
  const [errors, setErrors] = useState({});
  const [partErrors, setPartErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [foundByPhone, setFoundByPhone] = useState(false);

  const jobId = job?.id;
  const sched = preset?.schedule;
  const presetKey = preset ? `${preset.lead?.id || ''}|${preset.customerId || ''}|${sched ? `${sched.scheduledOn}|${sched.startTime ?? ''}|${sched.technicianId ?? ''}` : ''}` : '';
  useEffect(() => {
    if (!open) return;
    const { job: j, parts: p, preset: pre, customers: list } = openedWith.current;
    setErrors({});
    setPartErrors({});
    setSaving(false);
    setFoundByPhone(false);
    setCustomerForm(emptyCustomerForm(company.country));
    if (j) {
      setForm(jobToForm(j, p || [], currency));
      setMode('existing');
      setCustomerId(j.customer_id);
      return;
    }
    const lead = pre?.lead;
    const slot = pre?.schedule || {};
    if (lead) {
      setForm({ ...jobFormFromLead(lead, today), ...slot });
      // The lead is already linked to a customer, or a customer has the same number: use them.
      const known = (lead.customer_id && list.find((c) => c.id === lead.customer_id)) || findCustomerByPhone(list, lead.phone);
      if (known) {
        setMode('existing');
        setCustomerId(known.id);
        setFoundByPhone(!lead.customer_id);
      } else {
        setMode('new');
        setCustomerId(null);
        setCustomerForm(customerFormFromLead(lead, company.country));
      }
      return;
    }
    setForm(emptyJobForm(today, slot));
    const known = pre?.customerId && list.find((c) => c.id === pre.customerId);
    setMode(known || list.length ? 'existing' : 'new');
    setCustomerId(known ? known.id : null);
  }, [open, jobId, presetKey, currency, company.country, today]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const setCustomer = (key, value) => {
    setCustomerForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[`customer.${key}`] ? { ...e, [`customer.${key}`]: undefined } : e));
  };
  const setStatus = (status) => {
    setForm((f) => ({ ...f, status, doneOn: status === 'completed' ? f.doneOn || today : '' }));
  };

  const totals = useMemo(() => formTotals(form, currency), [form, currency]);

  // Technicians to choose from: the active ones, plus this job's own one if taken off the calendar.
  const techChoices = useMemo(() => {
    const list = [...staff.active];
    const own = form.technicianId && staff.byId.get(form.technicianId);
    if (own && !own.active) list.push(own);
    return list;
  }, [staff.active, staff.byId, form.technicianId]);
  const clashes = useMemo(
    () =>
      clashesWith(otherJobs, {
        technicianId: form.technicianId || null,
        day: form.scheduledOn || null,
        start: form.startTime === '' ? null : Number(form.startTime),
        duration: Number(form.duration),
        exceptId: job?.id || null,
      }),
    [otherJobs, form.technicianId, form.scheduledOn, form.startTime, form.duration, job?.id],
  );
  const picked = customerId ? customers.find((c) => c.id === customerId) : null;

  // Warn when the new customer's number is already saved, and offer to use that customer.
  const samePhone = useMemo(() => {
    if (mode !== 'new' || !customerForm.phone.trim()) return null;
    const checked = checkPhone(customerForm.phoneCountry, customerForm.phone);
    return checked.ok ? findCustomerByPhone(customers, checked.e164) : null;
  }, [mode, customerForm.phone, customerForm.phoneCountry, customers]);

  function showFirstError() {
    requestAnimationFrame(() => {
      const el = document.querySelector('.sheet .field--error');
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.querySelector('input, textarea, select, button')?.focus({ preventScroll: true });
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateJob(form, currency, options.items, staff.items);
    const nextErrors = { ...(result.errors || {}) };
    let newCustomer = null;
    if (mode === 'new') {
      const c = validateCustomer(customerForm);
      if (c.errors) for (const [k, v] of Object.entries(c.errors)) nextErrors[`customer.${k}`] = v;
      else newCustomer = c.row;
    } else if (!customerId) {
      nextErrors.customer = 'jobs.form.pickCustomer';
    }
    if (form.status === 'completed' && form.doneOn > today) nextErrors.doneOn = 'jobs.form.doneInFuture';
    if (Object.keys(nextErrors).some((k) => nextErrors[k]) || result.partErrors) {
      setErrors(nextErrors);
      setPartErrors(result.partErrors || {});
      showFirstError();
      return;
    }
    setSaving(true);
    try {
      const saved = await saveJob({
        companyId: company.id,
        jobId: isEdit ? job.id : null,
        customerId: mode === 'existing' ? customerId : null,
        newCustomer,
        job: { ...result.job, lead_id: !isEdit && preset?.lead ? preset.lead.id : null },
        parts: result.parts,
      });
      toast.success(t(isEdit ? 'jobs.updated' : 'jobs.added', { number: `J-${String(saved.number).padStart(4, '0')}` }));
      onSaved(saved, !isEdit);
    } catch (err) {
      setSaving(false);
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const err = (key) => errors[key] && t(errors[key]);

  let description = t('jobs.form.addHint');
  if (isEdit) description = `J-${String(job.number).padStart(4, '0')} · ${job.customer?.name || ''}`;
  else if (preset?.lead) description = t('jobs.form.fromLead', { name: preset.lead.name });

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      size="lg"
      title={isEdit ? t('jobs.editTitle') : t('jobs.add')}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {isEdit ? t('common.save') : t('jobs.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form job-form" onSubmit={submit} noValidate>
        {invoice && <Alert kind="info">{t('jobs.form.invoicedAlert', { number: invoiceNo })}</Alert>}
        {/* ---------- Customer ---------- */}
        <section className="form-section">
          <div className="form-section__head">
            <h3 className="form-section__title">{t('jobs.form.customer')}</h3>
            {!picked && (
              <Segmented
                size="sm"
                label={t('jobs.form.customer')}
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setErrors((x) => ({ ...x, customer: undefined }));
                }}
                options={[
                  { value: 'existing', label: t('jobs.form.existing') },
                  { value: 'new', label: t('jobs.form.newCustomer') },
                ]}
              />
            )}
          </div>

          {mode === 'existing' && picked && (
            <>
              <CustomerCard
                customer={picked}
                onChange={
                  invoice
                    ? null
                    : () => {
                        setCustomerId(null);
                        setFoundByPhone(false);
                      }
                }
              />
              {foundByPhone && <p className="field__hint form-section__hint">{t('jobs.form.foundByPhone')}</p>}
            </>
          )}
          {mode === 'existing' && !picked && (
            <CustomerSearch
              customers={customers}
              error={err('customer')}
              onPick={(c) => {
                setCustomerId(c.id);
                setErrors((x) => ({ ...x, customer: undefined }));
              }}
            />
          )}
          {mode === 'new' && (
            <div className="form-section__fields fade-in">
              <TextField
                label={t('customers.fields.name')}
                icon={UserRound}
                placeholder={t('leads.fields.namePlaceholder')}
                maxLength={120}
                autoComplete="off"
                value={customerForm.name}
                onChange={(e) => setCustomer('name', e.target.value)}
                error={err('customer.name')}
                data-autofocus
              />
              <PhoneField
                label={t('leads.fields.phone')}
                extra={optional}
                country={customerForm.phoneCountry}
                onCountryChange={(c) => setCustomer('phoneCountry', c)}
                value={customerForm.phone}
                onChange={(e) => setCustomer('phone', e.target.value)}
                error={err('customer.phone')}
              />
              {samePhone && (
                <Alert kind="info">
                  {t('customers.duplicate', { name: samePhone.name })}{' '}
                  <button
                    type="button"
                    className="link-btn link-btn--inline"
                    onClick={() => {
                      setMode('existing');
                      setCustomerId(samePhone.id);
                    }}
                  >
                    {t('jobs.form.useThisCustomer')}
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
                value={customerForm.area}
                onChange={(e) => setCustomer('area', e.target.value)}
                error={err('customer.area')}
              />
              <TextAreaField
                label={t('customers.fields.address')}
                extra={optional}
                placeholder={t('customers.fields.addressPlaceholder')}
                maxLength={500}
                rows={2}
                value={customerForm.address}
                onChange={(e) => setCustomer('address', e.target.value)}
                error={err('customer.address')}
              />
            </div>
          )}
        </section>

        {/* ---------- The work ---------- */}
        <section className="form-section">
          <h3 className="form-section__title">{t('jobs.form.work')}</h3>
          <OptionChips kind="service" label={t('jobs.form.service')} value={form.service} onChange={(v) => set('service', v)} error={err('service')} allowClear />
          <OptionChips
            kind="lead_source"
            label={t('jobs.form.source')}
            hint={preset?.lead && !isEdit ? t('jobs.form.sourceFromLead') : t('jobs.form.sourceHint')}
            value={form.source}
            onChange={(v) => set('source', v)}
            error={err('source')}
          />
          <TextAreaField
            label={t('jobs.form.description')}
            extra={optional}
            placeholder={t('jobs.form.descriptionPlaceholder')}
            maxLength={2000}
            rows={2}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            error={err('description')}
          />
          <ScheduleFields
            value={form}
            onChange={(patch) => {
              setForm((f) => ({ ...f, ...patch }));
              setErrors((e) => ({ ...e, scheduledOn: undefined, startTime: undefined, duration: undefined, technicianId: undefined }));
            }}
            errors={errors}
            today={today}
            staff={techChoices}
            clashes={clashes}
            staffHint={staff.ready && staff.active.length === 0 ? t('dispatch.noStaffHint') : null}
          />
          <div className="field">
            <span className="field__label" id={statusLabelId}>
              {t('jobs.form.status')}
            </span>
            <StatusPicker value={form.status} onChange={setStatus} labelId={statusLabelId} disabled={Boolean(invoice)} />
          </div>
          {form.status === 'completed' && (
            <div className="fade-in">
              <DateField
                label={t('jobs.form.doneOn')}
                hint={t('jobs.form.doneOnHint')}
                max={today}
                value={form.doneOn}
                onChange={(e) => set('doneOn', e.target.value || today)}
                error={err('doneOn')}
              />
            </div>
          )}
        </section>

        {/* ---------- Money ---------- */}
        <section className="form-section">
          <h3 className="form-section__title">{t('jobs.form.money')}</h3>
          <MoneyField
            label={t('jobs.form.charge')}
            hint={invoice ? t('jobs.form.chargeFromInvoice', { number: invoiceNo }) : t('jobs.form.chargeHint')}
            currency={currency}
            disabled={Boolean(invoice)}
            value={form.charge}
            onChange={(e) => set('charge', e.target.value)}
            error={err('charge')}
          />
          <PartsEditor
            parts={form.parts}
            lines={totals.lines}
            errors={partErrors}
            currency={currency}
            onChange={(next) => {
              setForm((f) => ({ ...f, parts: next }));
              setPartErrors({});
            }}
          />
          <ProfitBox charge={totals.charge} parts={totals.parts} profit={totals.profit} margin={totals.margin} currency={currency} />
          {form.status === 'completed' && totals.charge === 0 && (
            <p className="field__hint form-section__hint">{t('jobs.form.zeroChargeDone')}</p>
          )}
        </section>

        <TextAreaField
          label={t('jobs.form.notes')}
          extra={optional}
          placeholder={t('jobs.form.notesPlaceholder')}
          maxLength={2000}
          rows={2}
          value={form.notes}
          onChange={(e) => set('notes', e.target.value)}
          error={err('notes')}
        />
      </form>
    </Drawer>
  );
}
