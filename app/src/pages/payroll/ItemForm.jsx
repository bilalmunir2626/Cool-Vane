// For one month only: a bonus, overtime, a deduction, an advance, or a different salary.
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { ChipGroup, DateField, MoneyField, SelectField, TextField } from '../../components/Fields.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { toDecimalString } from '../../lib/money.js';
import { addMonths } from '../../lib/months.js';
import { ITEM_KINDS, MAX_NOTE, MONTHS_AHEAD, changedMonths, firstMonthOf, personMonth, termsIn, validateItem } from '../../lib/payroll.js';
import { ProfitChanges, monthsBack, showFirstError, useErrorText, useShow } from './PayrollBits.jsx';

function toForm({ item, kind, month, today }, currency) {
  if (item) return { kind: item.kind, month: item.month, amount: toDecimalString(item.amount, currency), givenOn: item.givenOn || '', note: item.note };
  return { kind, month, amount: '', givenOn: kind === 'advance' ? today : '', note: '' };
}

/** item: the record being changed, or null for a new one. onSave(person, item) returns true when saved. */
export default function ItemForm({ open, person, name, kind, month, item, now, onClose, onSave }) {
  const { t } = useI18n();
  const { company, monthStart } = useAuth();
  const show = useShow();
  const formId = useId();
  const currency = company.currency;
  const { today } = now;
  const ctx = { startDay: monthStart, today };
  const [form, setForm] = useState(null);
  const [result, setResult] = useState({});
  const [saving, setSaving] = useState(false);
  const err = useErrorText(result);

  useEffect(() => {
    if (!open || !person) return;
    setForm(toForm({ item, kind, month, today }, currency));
    setResult({});
    setSaving(false);
  }, [open, person, item, kind, month]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person || !form) return null;

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setResult({});
  };
  const pickKind = (value) => {
    setForm((f) => ({ ...f, kind: value, givenOn: value === 'advance' ? f.givenOn || today : f.givenOn }));
    setResult({});
  };

  // Only months that have a salary.
  const months = monthsBack(firstMonthOf(person), [addMonths(now.month, MONTHS_AHEAD), form.month].sort().pop())
    .filter((m) => termsIn(person, m))
    .map((m) => ({ value: m, label: show.month(m) }));
  const before = personMonth(person, form.month, ctx);
  const checked = validateItem(form, person, { currency, today }, item);
  const after = checked.after ? personMonth(checked.after, form.month, ctx) : null;
  const changes = checked.after ? changedMonths(person, checked.after, ctx) : [];

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (checked.errors) {
      setResult(checked);
      showFirstError();
      return;
    }
    setSaving(true);
    const ok = await onSave(person, item, checked.item);
    if (!ok) setSaving(false);
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const isSalary = form.kind === 'salary';

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t(item ? 'payroll.item.editTitle' : 'payroll.item.title')}
      description={name}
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
        {item ? (
          <p className="pay-example">{t('payroll.item.editing', { kind: t(`payroll.kinds.${item.kind}`), month: show.month(item.month) })}</p>
        ) : (
          <>
            <ChipGroup label={t('payroll.item.kind')} options={ITEM_KINDS.map((k) => ({ value: k, label: t(`payroll.kinds.${k}`) }))} value={form.kind} onChange={pickKind} error={err('kind')} />
            <SelectField label={t('payroll.month.label')} options={months} value={form.month} onChange={(e) => set('month', e.target.value)} error={err('month')} />
          </>
        )}
        <MoneyField
          label={t(isSalary ? 'payroll.item.salaryAmount' : 'payroll.item.amount')}
          hint={t(`payroll.item.hints.${form.kind}`, { value: before ? show.money(before.normal) : '' })}
          currency={currency}
          value={form.amount}
          onChange={(e) => set('amount', e.target.value)}
          error={err('amount')}
          data-autofocus
        />
        {form.kind === 'advance' && (
          <DateField label={t('payroll.item.givenOn')} extra={optional} max={today} value={form.givenOn} onChange={(e) => set('givenOn', e.target.value)} error={err('givenOn')} />
        )}
        <TextField
          label={t('payroll.item.note')}
          extra={optional}
          placeholder={t(`payroll.item.notes.${form.kind}`)}
          maxLength={MAX_NOTE}
          autoComplete="off"
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
          error={err('note')}
        />
        {after && (
          <dl className="pay-result" role="status">
            <div>
              <dt>{t(after.counted ? 'payroll.item.resultOff' : 'payroll.item.resultCost', { month: show.month(after.month), date: show.shortDay(after.off) })}</dt>
              <dd className="num">
                <bdi>{show.money(after.cost)}</bdi>
              </dd>
            </div>
            {!after.paid && (
              <div>
                <dt>{t('payroll.item.resultLeft', { date: show.shortDay(after.payOn) })}</dt>
                <dd className="num">
                  <bdi>{show.money(after.left)}</bdi>
                </dd>
              </div>
            )}
          </dl>
        )}
        <ProfitChanges changes={changes} />
      </form>
    </Modal>
  );
}
