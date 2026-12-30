// "Add part" and "Edit part": name, code, unit, cost and selling price, and stock settings.
// A new part and its starting stock are saved together: all or nothing.
import { useEffect, useId, useRef, useState } from 'react';
import { Hash, Package } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { MoneyField, SelectField, TextAreaField, TextField } from '../../components/Fields.jsx';
import { ChangedAlert } from '../../components/RecordNotes.jsx';
import { Button, Drawer, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoney } from '../../lib/money.js';
import { UNITS, emptyPartForm, formatQty, partNumbers, partToForm, validatePart } from '../../lib/parts.js';
import { savePart } from '../../lib/partsApi.js';
import '../../styles/dispatch.css';

/** A number of things (not money): "In stock now", "Low stock alert at". */
function QtyField({ label, hint, error, unit, id, extra, ...input }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <div className="field__top">
        <label className="field__label" htmlFor={fieldId}>
          {label}
        </label>
        {extra && <span className="field__optional">{extra}</span>}
      </div>
      <div className="money-input" dir="ltr">
        <input
          id={fieldId}
          className="input num"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={`${fieldId}-msg`}
          {...input}
        />
        <span className="money-input__code" aria-hidden="true">
          {unit}
        </span>
      </div>
      {error ? (
        <p className="field__error" id={`${fieldId}-msg`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${fieldId}-msg`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** onNewer(part): someone else changed this part while the form was open, and this is how it is now. */
export default function PartForm({ open, part, parts, onClose, onSaved, onNewer }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const formId = useId();
  const switchId = useId();
  const currency = company.currency;
  const isEdit = Boolean(part);
  const partRef = useRef(part);
  partRef.current = part;

  const [form, setForm] = useState(emptyPartForm);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newer, setNewer] = useState(null); // the version someone else saved while this was open

  const partId = part?.id;
  useEffect(() => {
    if (!open) return;
    setForm(partRef.current ? partToForm(partRef.current, currency) : emptyPartForm());
    setErrors({});
    setSaving(false);
    setNewer(null);
  }, [open, partId, currency]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const onInput = (key) => (e) => set(key, e.target.value);

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validatePart(form, currency, parts, part?.id || null);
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
      const saved = await savePart({ companyId: company.id, before: newer || part, part: result.part, opening: result.opening });
      toast.success(t(isEdit ? 'parts.updated' : 'parts.added', { name: saved.name }));
      onSaved(saved, !isEdit);
    } catch (err) {
      setSaving(false);
      if (err.code === 'part_changed' && err.fresh) {
        setNewer(err.fresh);
        onNewer(err.fresh);
      } else toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const err = (key) => errors[key] && t(errors[key]);
  const unitShort = t(`parts.unitShort.${form.unit}`);
  const stockNow = isEdit && part.track_stock ? partNumbers(part, currency).inStock : null;

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={isEdit ? t('parts.editTitle') : t('parts.add')}
      description={isEdit ? part.name : t('parts.addHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {isEdit ? t('common.save') : t('parts.form.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form job-form" onSubmit={submit} noValidate>
        {newer && <ChangedAlert key={newer.updated_at} name={part.name} />}
        <section className="form-section">
          <h3 className="form-section__title">{t('parts.form.details')}</h3>
          <TextField
            label={t('parts.form.name')}
            icon={Package}
            placeholder={t('parts.form.namePlaceholder')}
            maxLength={120}
            autoComplete="off"
            value={form.name}
            onChange={onInput('name')}
            error={err('name')}
            data-autofocus
          />
          <div className="part-form-row">
            <TextField
              label={t('parts.form.code')}
              extra={optional}
              icon={Hash}
              ltr
              placeholder={t('parts.form.codePlaceholder')}
              maxLength={40}
              autoComplete="off"
              value={form.code}
              onChange={onInput('code')}
              error={err('code')}
            />
            <SelectField
              label={t('parts.form.unit')}
              value={form.unit}
              onChange={onInput('unit')}
              error={err('unit')}
              options={UNITS.map((u) => ({ value: u, label: t(`parts.units.${u}`) }))}
            />
          </div>
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('parts.form.money')}</h3>
          <MoneyField label={t('parts.form.unitCost')} hint={t('parts.form.unitCostHint')} currency={currency} value={form.unitCost} onChange={onInput('unitCost')} error={err('unitCost')} />
          <MoneyField
            label={t('parts.form.sellPrice')}
            extra={optional}
            hint={t('parts.form.sellPriceHint')}
            currency={currency}
            value={form.sellPrice}
            onChange={onInput('sellPrice')}
            error={err('sellPrice')}
          />
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('parts.form.stock')}</h3>
          <div className="part-switch-row">
            <span className="part-switch-row__text">
              <label className="field__label" htmlFor={switchId}>
                {t('parts.form.trackStock')}
              </label>
              <span className="field__hint">{t('parts.form.trackStockHint')}</span>
            </span>
            <label className="switch">
              <input id={switchId} type="checkbox" role="switch" checked={form.trackStock} onChange={(e) => set('trackStock', e.target.checked)} />
              <span className="switch__track" aria-hidden="true">
                <span className="switch__thumb" />
              </span>
            </label>
          </div>
          {form.trackStock && (
            <div className="form-section__fields fade-in">
              {!isEdit && (
                <QtyField
                  label={t('parts.form.opening')}
                  extra={t('leads.fields.optional')}
                  hint={t('parts.form.openingHint')}
                  unit={unitShort}
                  value={form.opening}
                  onChange={onInput('opening')}
                  error={err('opening')}
                />
              )}
              {isEdit && stockNow !== null && (
                <p className="field__hint">{t('parts.stock.now', { qty: `${formatQty(stockNow, lang)} ${unitShort}` })}</p>
              )}
              <QtyField
                label={t('parts.form.lowAt')}
                extra={t('leads.fields.optional')}
                hint={t('parts.form.lowAtHint')}
                unit={unitShort}
                value={form.lowAt}
                onChange={onInput('lowAt')}
                error={err('lowAt')}
              />
            </div>
          )}
        </section>

        <TextAreaField
          label={t('parts.form.notes')}
          extra={optional}
          placeholder={t('parts.form.notesPlaceholder')}
          maxLength={1000}
          rows={2}
          value={form.notes}
          onChange={onInput('notes')}
          error={err('notes')}
        />
        {isEdit && form.unitCost && part && String(form.unitCost) !== String(partToForm(part, currency).unitCost) && (
          <p className="field__hint">{t('parts.stock.setCostHint', { value: formatMoney(partNumbers(part, currency).cost, currency, lang) })}</p>
        )}
      </form>
    </Drawer>
  );
}
