// "New invoice" (from a Done job, or typed by hand for a customer) and "Edit invoice":
// who it is for, the days, the lines and the totals. The invoice and its lines are saved together.
// From a job, the job's charge follows the invoice amount before VAT. Without a job, the invoice itself is the sale.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapPin, Plus, UserRound, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { DateField, PhoneField, TextAreaField, TextField } from '../../components/Fields.jsx';
import { Button, Drawer, Segmented, useToast } from '../../components/ui/index.js';
import { checkPhone } from '../../lib/countries.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney, toDecimalString, toMinor } from '../../lib/money.js';
import { monthOf } from '../../lib/months.js';
import { addDays, formatMonth } from '../../lib/time.js';
import { emptyCustomerForm, findCustomerByPhone, jobNumber, validateCustomer } from '../../lib/jobs.js';
import {
  DUE_PRESETS,
  MAX_LINES,
  billAddressOf,
  daysBetween,
  defaultLineText,
  emptyInvoiceForm,
  emptyLine,
  formPartsCost,
  formTotals,
  invoiceFormFromJob,
  invoiceNumber,
  invoiceToForm,
  unbilledJobsOf,
  validateInvoice,
  vatBasis,
} from '../../lib/invoices.js';
import { saveInvoice } from '../../lib/invoicesApi.js';
import { fetchJobParts } from '../../lib/jobsApi.js';
import { useParts } from '../../lib/useParts.js';
import { LinkedNote, PartNameInput } from '../parts/PartPicker.jsx';
import '../../styles/parts.css';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { CustomerCard, CustomerSearch } from '../jobs/JobForm.jsx';
import { InvoiceLedger, useDaysLabel } from './InvoiceBits.jsx';

/**
 * The invoice lines: what was done, how many, price of one. Line totals update while typing.
 * catalog (invoices without a job): typing a line offers parts from the parts list. A picked part
 * leaves stock when the invoice is saved, and its cost comes off profit.
 */
function LinesEditor({ lines, totals, errors, currency, onChange, error, catalog = null }) {
  const { t, lang } = useI18n();
  const update = (key, field, value) => onChange(lines.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  const patch = (key, changes) => onChange(lines.map((l) => (l.key === key ? { ...l, ...changes } : l)));
  const remove = (key) => onChange(lines.filter((l) => l.key !== key));
  const add = () => {
    onChange([...lines, emptyLine()]);
    // Put the cursor in the new line's text.
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll('.sheet .invoice-line');
      rows[rows.length - 1]?.querySelector('input')?.focus();
    });
  };
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <div className="field__top">
        <span className="field__label">{t('invoices.form.lines')}</span>
      </div>
      <ul className="parts">
        {lines.map((l, i) => {
          const e = errors[l.key] || {};
          return (
            <li key={l.key} className={`part-row invoice-line${Object.keys(e).length ? ' field--error' : ''}`}>
              {catalog ? (
                <div className="part-row__name">
                  <PartNameInput
                    value={l.description}
                    linked={Boolean(l.partId)}
                    parts={catalog.active}
                    currency={currency}
                    showPrice
                    placeholder={catalog.active.length ? t('invoices.form.linePartPlaceholder') : t('invoices.form.linePlaceholder')}
                    aria-label={`${t('invoices.form.description')} ${i + 1}`}
                    aria-invalid={e.description ? 'true' : undefined}
                    maxLength={300}
                    // Changing the text of a picked part makes it a line typed by hand.
                    onChange={(text) => patch(l.key, l.partId ? { description: text, partId: '', unitCost: null } : { description: text })}
                    onPick={(part) =>
                      patch(l.key, {
                        partId: part.id,
                        unitCost: null,
                        description: part.name.slice(0, 300),
                        unitPrice: part.sell_price === null || part.sell_price === undefined ? l.unitPrice : toDecimalString(toMinor(part.sell_price, currency) ?? 0, currency),
                      })
                    }
                  />
                </div>
              ) : (
                <input
                  className="input part-row__name"
                  placeholder={t('invoices.form.linePlaceholder')}
                  aria-label={`${t('invoices.form.description')} ${i + 1}`}
                  aria-invalid={e.description ? 'true' : undefined}
                  maxLength={300}
                  value={l.description}
                  onChange={(ev) => update(l.key, 'description', ev.target.value)}
                />
              )}
              <label className="part-row__qty">
                <span className="part-row__tag">{t('jobs.form.qty')}</span>
                <input
                  className="input num"
                  inputMode="decimal"
                  dir="ltr"
                  aria-invalid={e.quantity ? 'true' : undefined}
                  value={l.quantity}
                  onChange={(ev) => update(l.key, 'quantity', ev.target.value)}
                />
              </label>
              <label className="part-row__cost">
                <span className="part-row__tag">{t('invoices.form.unitPrice', { currency })}</span>
                <input
                  className="input num"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="0"
                  aria-invalid={e.unitPrice ? 'true' : undefined}
                  value={l.unitPrice}
                  onChange={(ev) => update(l.key, 'unitPrice', ev.target.value)}
                />
              </label>
              <span className="part-row__total num" aria-label={t('jobs.form.lineTotal')}>
                <bdi>{formatMoney(totals.lines[i] || 0, currency, lang)}</bdi>
              </span>
              <button
                type="button"
                className="icon-btn part-row__remove"
                onClick={() => remove(l.key)}
                aria-label={t('invoices.form.removeLine')}
                disabled={lines.length === 1}
              >
                <X size={17} aria-hidden="true" />
              </button>
              {catalog && l.partId && <LinkedNote part={catalog.byId.get(l.partId)} currency={currency} />}
              {Object.keys(e).length > 0 && <p className="field__error part-row__error">{t(e.description || e.quantity || e.unitPrice)}</p>}
            </li>
          );
        })}
      </ul>
      {lines.length < MAX_LINES && (
        <Button variant="secondary" size="sm" icon={Plus} onClick={add} className="parts__add">
          {t('invoices.form.addLine')}
        </Button>
      )}
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

/** Due day: on receipt, in 7, 15 or 30 days, or any day after the issue day. */
function DuePicker({ issuedOn, value, onChange, error }) {
  const { t } = useI18n();
  const daysLabel = useDaysLabel();
  const id = useId();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(issuedOn || '') ? issuedOn : null;
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <div className="field__top">
        <label className="field__label" htmlFor={id}>
          {t('invoices.form.dueOn')}
        </label>
      </div>
      {base && (
        <div className="chips" role="group" aria-label={t('invoices.form.dueOn')}>
          {DUE_PRESETS.map((days) => {
            const date = addDays(base, days);
            return (
              <button key={days} type="button" className={`chip${value === date ? ' is-on' : ''}`} aria-pressed={value === date} onClick={() => onChange(date)}>
                <span>{days === 0 ? t('invoices.form.onReceipt') : t('invoices.form.inDays', { days: daysLabel(days) })}</span>
              </button>
            );
          })}
        </div>
      )}
      <input id={id} className="input input--date" type="date" min={base || undefined} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? 'true' : undefined} />
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

/**
 * job: the Done job to invoice (new invoices). invoice + lines: the invoice to edit.
 * Neither (manual = true): a new invoice typed by hand. customers: saved customers to pick from.
 * waitingJobs: Done jobs with no invoice; onBillJob(job) switches to billing that job instead.
 * settings: the company's invoice details (VAT rate and payment days for new invoices).
 * onConflict(invoice): someone else changed it meanwhile; the page loads the latest version.
 */
export default function InvoiceForm({ open, job, invoice, lines, settings, today, manual = false, customers = [], waitingJobs = [], onBillJob, onClose, onSaved, onConflict }) {
  const { t, lang } = useI18n();
  const { company, monthStart } = useAuth();
  const toast = useToast();
  const options = useCompanyOptions();
  const formId = useId();
  const currency = company.currency;
  const isEdit = Boolean(invoice);
  const isManual = !isEdit && !job && manual;
  // Parts can be sold on invoices without a job (a job's invoice follows the job's own parts).
  const sellsParts = isManual || (isEdit && !invoice?.job_id);
  const catalog = useParts();
  const { reload: reloadCatalog } = catalog;
  useEffect(() => {
    if (open && sellsParts) reloadCatalog();
  }, [open, sellsParts, reloadCatalog]);

  const [form, setForm] = useState(null);
  // Manual invoices: a saved customer, or a new one added with the invoice.
  const [mode, setMode] = useState('existing');
  const [customerId, setCustomerId] = useState(null);
  const [customerForm, setCustomerForm] = useState(() => emptyCustomerForm(company.country));
  const [billTouched, setBillTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [lineErrors, setLineErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const linesTouched = useRef(false);

  // What the panel opened with (a background refresh must not wipe what is being typed).
  const openedWith = useRef({ job, invoice, lines, settings, customers });
  openedWith.current = { job, invoice, lines, settings, customers };
  const key = invoice ? `i:${invoice.id}:${invoice.updated_at}` : job ? `j:${job.id}` : manual ? 'manual' : '';
  useEffect(() => {
    if (!open || !key) return;
    const { job: j, invoice: inv, lines: ls, settings: s, customers: list } = openedWith.current;
    setErrors({});
    setLineErrors({});
    setSaving(false);
    setBillTouched(false);
    // Switching to another invoice in the same panel (e.g. "Bill J-0013 instead"): keep keyboard focus in the panel.
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) document.querySelector('.sheet.is-open .sheet__panel')?.focus({ preventScroll: true });
    });
    setCustomerId(null);
    setCustomerForm(emptyCustomerForm(company.country));
    if (!inv && !j) {
      setMode(list.length ? 'existing' : 'new');
      setForm(emptyInvoiceForm({ today, paymentDays: s?.payment_days ?? 0 }));
      return;
    }
    if (inv) {
      setForm(invoiceToForm(inv, ls || [], currency));
      return;
    }
    const serviceLabel = j.service ? options.label('service', j.service) : null;
    const build = (parts) => invoiceFormFromJob(j, { today, currency, paymentDays: s?.payment_days ?? 0, lineText: defaultLineText(j, serviceLabel, t), parts });
    setForm(build([]));
    linesTouched.current = false;
    // Parts the customer pays for get their own lines (the total stays the job's charge).
    // Only filled in if nothing was typed yet.
    let alive = true;
    fetchJobParts(j.id)
      .then((parts) => {
        if (alive && !linesTouched.current && parts.some((p) => p.unit_price !== null && p.unit_price !== undefined)) setForm(build(parts));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, key, currency, today, company.country]); // eslint-disable-line react-hooks/exhaustive-deps

  // New invoices use the company's VAT rate; an invoice keeps the rate it was made with.
  const basis = vatBasis((isEdit ? invoice?.vat_rate : settings?.vat_rate) ?? 0) ?? 0;
  const totals = useMemo(() => (form ? formTotals(form, currency, basis) : null), [form, currency, basis]);
  const partsMoney = useMemo(() => (form && sellsParts ? formPartsCost(form, catalog.byId, currency) : null), [form, sellsParts, catalog.byId, currency]);
  const theJob = isEdit ? invoice?.job : job;
  const jobCharge = !theJob ? null : isEdit ? toMinor(invoice?.subtotal ?? 0, currency) : toMinor(job?.charge ?? 0, currency);
  const picked = isManual && mode === 'existing' && customerId ? customers.find((c) => c.id === customerId) || null : null;
  // This customer has Done jobs with no invoice: billing them here as well would count the work twice.
  const unbilled = isManual && picked ? unbilledJobsOf(picked.id, waitingJobs) : [];
  const samePhone = useMemo(() => {
    if (!isManual || mode !== 'new' || !customerForm.phone.trim()) return null;
    const checked = checkPhone(customerForm.phoneCountry, customerForm.phone);
    return checked.ok ? findCustomerByPhone(customers, checked.e164) : null;
  }, [isManual, mode, customerForm.phone, customerForm.phoneCountry, customers]);

  if (!form) return null;

  const set = (k, value) => {
    linesTouched.current = true;
    setForm((f) => ({ ...f, [k]: value }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
    if (k === 'billName' || k === 'billAddress') setBillTouched(true);
  };
  // Until the bill-to is typed by hand, it follows the chosen customer.
  const followCustomer = (name, address) => {
    if (billTouched) return;
    setForm((f) => ({ ...f, billName: name, billAddress: address }));
    setErrors((e) => ({ ...e, billName: undefined }));
  };
  const pickCustomer = (c) => {
    setCustomerId(c?.id || null);
    setErrors((x) => ({ ...x, customer: undefined }));
    followCustomer(c?.name || '', billAddressOf(c));
  };
  const setCustomer = (k, value) => {
    const next = { ...customerForm, [k]: value };
    setCustomerForm(next);
    setErrors((e) => (e[`customer.${k}`] ? { ...e, [`customer.${k}`]: undefined } : e));
    followCustomer(next.name.trim(), billAddressOf({ area: next.area.trim(), address: next.address.trim() }));
  };
  const switchMode = (m) => {
    setMode(m);
    setErrors((x) => ({ ...x, customer: undefined }));
    if (m === 'existing') followCustomer(picked?.name || '', billAddressOf(picked));
    else followCustomer(customerForm.name.trim(), billAddressOf({ area: customerForm.area.trim(), address: customerForm.address.trim() }));
  };
  const setIssued = (value) => {
    // Keep the same payment time when the issue day moves (e.g. "in 7 days").
    setForm((f) => {
      const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
      const gap = ok(value) && ok(f.issuedOn) && ok(f.dueOn) ? Math.max(0, daysBetween(f.issuedOn, f.dueOn)) : null;
      return { ...f, issuedOn: value, dueOn: gap === null ? f.dueOn : addDays(value, gap) };
    });
    setErrors((e) => ({ ...e, issuedOn: undefined, dueOn: undefined }));
  };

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
    const result = validateInvoice(form, currency, { today });
    const nextErrors = { ...(result.errors || {}) };
    let newCustomer = null;
    if (isManual && mode === 'new') {
      const c = validateCustomer(customerForm);
      if (c.errors) for (const [k, v] of Object.entries(c.errors)) nextErrors[`customer.${k}`] = v;
      else newCustomer = c.row;
    } else if (isManual && !customerId) {
      nextErrors.customer = 'jobs.form.pickCustomer';
    }
    if (Object.keys(nextErrors).some((k) => nextErrors[k])) {
      setErrors(nextErrors);
      setLineErrors(result.lineErrors || {});
      showFirstError();
      return;
    }
    setSaving(true);
    try {
      const saved = await saveInvoice({
        companyId: company.id,
        invoiceId: isEdit ? invoice.id : null,
        jobId: isEdit || isManual ? null : job.id,
        customerId: isManual && mode === 'existing' ? customerId : null,
        newCustomer: isManual && mode === 'new' ? { name: newCustomer.name, phone: newCustomer.phone, phone_country: newCustomer.phone_country, area: newCustomer.area, address: newCustomer.address } : null,
        invoice: result.invoice,
        lines: result.lines,
        expectedUpdatedAt: isEdit ? invoice.updated_at : null,
      });
      toast.success(t(isEdit ? 'invoices.updated' : 'invoices.added', { number: invoiceNumber(saved.number) }));
      onSaved(saved, !isEdit);
    } catch (err) {
      setSaving(false);
      if (err?.message?.includes('invoice_changed') && isEdit) {
        toast.error(t('invoices.changedByOther', { number: invoiceNumber(invoice.number) }), t('dispatch.changedByOtherText'));
        onConflict?.(invoice);
        return;
      }
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const err = (k) => errors[k] && t(errors[k]);
  const chargeChanges = totals && jobCharge !== null && totals.subtotal > 0 && totals.subtotal !== jobCharge;
  const doneMonth = theJob?.done_on ? formatMonth(monthOf(theJob.done_on, monthStart), lang) : null;

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      size="lg"
      title={isEdit ? t('invoices.editTitle', { number: invoiceNumber(invoice.number) }) : t('invoices.add')}
      description={theJob ? `${jobNumber(theJob.number)} · ${isEdit ? invoice.bill_name : job.customer?.name || ''}` : isEdit ? invoice.bill_name : t('invoices.form.manualHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {isEdit ? t('common.save') : t('invoices.create')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form job-form" onSubmit={submit} noValidate>
        {!isEdit && !isManual && <Alert kind="info">{t('invoices.form.fromJobHint')}</Alert>}

        {isManual && (
          <section className="form-section">
            <div className="form-section__head">
              <h3 className="form-section__title">{t('jobs.form.customer')}</h3>
              {!picked && (
                <Segmented
                  size="sm"
                  label={t('jobs.form.customer')}
                  value={mode}
                  onChange={switchMode}
                  options={[
                    { value: 'existing', label: t('jobs.form.existing') },
                    { value: 'new', label: t('jobs.form.newCustomer') },
                  ]}
                />
              )}
            </div>
            {mode === 'existing' && picked && <CustomerCard customer={picked} onChange={() => pickCustomer(null)} />}
            {mode === 'existing' && !picked && <CustomerSearch customers={customers} error={err('customer')} onPick={pickCustomer} />}
            {unbilled.length > 0 && (
              <Alert kind="warn">
                {t('invoices.form.unbilledJob', { name: picked.name, number: jobNumber(unbilled[0].number) })}{' '}
                <button type="button" className="link-btn link-btn--inline" onClick={() => onBillJob?.(unbilled[0])}>
                  {t('invoices.form.billThatJob', { number: jobNumber(unbilled[0].number) })}
                </button>
              </Alert>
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
                        pickCustomer(samePhone);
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
              </div>
            )}
          </section>
        )}

        <section className="form-section">
          <h3 className="form-section__title">{t('invoices.form.billTo')}</h3>
          <TextField
            label={t('invoices.form.billName')}
            hint={t('invoices.form.billNameHint')}
            icon={UserRound}
            maxLength={120}
            autoComplete="off"
            value={form.billName}
            onChange={(e) => set('billName', e.target.value)}
            error={err('billName')}
          />
          <TextAreaField
            label={t('customers.fields.address')}
            extra={optional}
            maxLength={500}
            rows={2}
            value={form.billAddress}
            onChange={(e) => set('billAddress', e.target.value)}
            error={err('billAddress')}
          />
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('invoices.form.dates')}</h3>
          <DateField label={t('invoices.form.issuedOn')} max={today} value={form.issuedOn} onChange={(e) => setIssued(e.target.value)} error={err('issuedOn')} />
          <DuePicker issuedOn={form.issuedOn} value={form.dueOn} onChange={(v) => set('dueOn', v)} error={err('dueOn')} />
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('invoices.form.work')}</h3>
          <LinesEditor
            lines={form.lines}
            totals={totals}
            errors={lineErrors}
            currency={currency}
            error={err('lines')}
            catalog={sellsParts ? catalog : null}
            onChange={(next) => {
              linesTouched.current = true;
              setForm((f) => ({ ...f, lines: next }));
              setLineErrors({});
              setErrors((e) => ({ ...e, lines: undefined }));
            }}
          />
          <InvoiceLedger money={{ subtotal: totals.subtotal, vat: totals.vat, total: totals.total }} vatRate={basis / 100} currency={currency} showPaid={false} tax={basis > 0} />
          {chargeChanges && (
            <p className="lead-detail__note lead-detail__note--warn">
              {t('invoices.form.chargeChanges', {
                from: formatMoney(jobCharge, currency, lang),
                to: formatMoney(totals.subtotal, currency, lang),
                month: doneMonth || '',
              })}
            </p>
          )}
          {partsMoney && partsMoney.cost + partsMoney.sales > 0 && (
            <p className={`field__hint form-section__hint invoice-parts-note${partsMoney.profit < 0 ? ' is-neg' : ''}`}>
              {t(form.countsInProfit === false ? 'invoices.form.partsNoteNoProfit' : 'invoices.form.partsNote', {
                cost: formatMoney(partsMoney.cost, currency, lang),
                profit: formatMoney(partsMoney.profit, currency, lang),
              })}
            </p>
          )}
          {basis > 0 && <p className="field__hint form-section__hint">{t('invoices.form.vatHint')}</p>}
          {typeof form.countsInProfit === 'boolean' && (
            <div className="field counts-field">
              <span className="field__label" id={`${formId}-counts`}>
                {t('invoices.form.countsInProfit')}
              </span>
              <Segmented
                size="sm"
                label={t('invoices.form.countsInProfit')}
                value={form.countsInProfit ? 'yes' : 'no'}
                onChange={(v) => setForm((f) => ({ ...f, countsInProfit: v === 'yes' }))}
                options={[
                  { value: 'yes', label: t('invoices.form.countsYes') },
                  { value: 'no', label: t('invoices.form.countsNo') },
                ]}
              />
              <p className="field__hint">{t(form.countsInProfit ? 'invoices.form.countsYesHint' : 'invoices.form.countsNoHint')}</p>
            </div>
          )}
        </section>

        <TextAreaField
          label={t('invoices.form.notes')}
          extra={optional}
          hint={t('invoices.form.notesHint')}
          maxLength={1000}
          rows={2}
          value={form.notes}
          onChange={(e) => set('notes', e.target.value)}
          error={err('notes')}
        />
      </form>
    </Drawer>
  );
}
