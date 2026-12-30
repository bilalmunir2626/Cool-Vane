// "Add expense" and "Edit expense". While the date is chosen, the form already says which month's profit
// the expense comes off, so nobody has to guess.
import { useEffect, useId, useRef, useState } from 'react';
import { CircleCheck, Store } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Alert } from '../../components/Ui.jsx';
import { DateField, MoneyField, TextAreaField, TextField } from '../../components/Fields.jsx';
import OptionChips from '../../components/OptionChips.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { isDateKey } from '../../lib/dispatch.js';
import { exactMinor } from '../../lib/invoices.js';
import { FIRST_DAY, MARKETING, MAX_DAYS_AHEAD, MAX_NOTE, MAX_PAID_TO, changedMonths, emptyExpenseForm, expenseToForm, findSame, newId, recentPayees, validateExpense } from '../../lib/expenses.js';
import { normalizeText } from '../../lib/leads.js';
import { addDays } from '../../lib/time.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { ProfitChanges, showFirstError, useShow } from '../payroll/PayrollBits.jsx';
import { DayTile, WhenItCounts, categoryIcon } from './ExpenseBits.jsx';

// In these countries a company can claim back the VAT on what it buys, so that part is not a cost.
const VAT_COUNTRIES = ['AE', 'SA', 'BH', 'OM'];

/**
 * expense: the one being changed, or null for a new one. copy: an expense to add once more, with today's date.
 * day, category: what a new expense starts with. items: the expenses that are loaded, to notice a double one.
 * onSave({ id, expense, values, another }) returns true when it is saved.
 */
export default function ExpenseForm({ open, expense, copy, day, category, items, today, onClose, onSave }) {
  const { t } = useI18n();
  const { company, monthStart } = useAuth();
  const options = useCompanyOptions();
  const show = useShow();
  const formId = useId();
  const id = useRef(null);
  const currency = company.currency;
  const [form, setForm] = useState(() => emptyExpenseForm(day));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(null); // null, 'one' or 'another'
  const [added, setAdded] = useState(null); // the one just saved with "Save and add another"

  // Fresh form every time the panel opens. What is typed stays when the list behind it is refreshed.
  const start = useRef(null);
  start.current = () => {
    if (expense) return expenseToForm(expense, currency);
    return copy ? { ...expenseToForm(copy, currency), spentOn: today } : emptyExpenseForm(day, category);
  };
  useEffect(() => {
    if (!open) return;
    id.current = newId();
    setForm(start.current());
    setErrors({});
    setSaving(null);
    setAdded(null);
  }, [open]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
    if (added) setAdded(null);
  };
  const err = (key) => errors[key] && t(errors[key]);

  const typed = isDateKey(form.spentOn) && form.spentOn >= FIRST_DAY ? form.spentOn : null;
  const amount = exactMinor(form.amount, currency);
  const same = typed && amount && form.category ? findSame(items, { spentOn: typed, amount, category: form.category }, expense?.id) : null;
  const changes = expense && typed && amount ? changedMonths(expense, { ...expense, spentOn: typed, amount }, { startDay: monthStart, today }) : [];
  // Names used before in this category, while the box is empty or says the start of one.
  const written = normalizeText(form.paidTo);
  const payees = recentPayees(items, form.category).filter((name) => normalizeText(name) !== written && normalizeText(name).includes(written));

  async function submit(another) {
    if (saving) return;
    const checked = validateExpense(form, { currency, today, custom: options.items, old: expense });
    if (checked.errors) {
      setErrors(checked.errors);
      showFirstError();
      return;
    }
    setSaving(another ? 'another' : 'one');
    const saved = await onSave({ id: id.current, expense, values: checked.expense, another });
    if (saved && !another) return; // the page closes the panel
    setSaving(null);
    if (!saved) return;
    // Next receipt: the same date, everything else empty.
    id.current = newId();
    setForm(emptyExpenseForm(form.spentOn));
    setErrors({});
    setAdded(checked.expense);
    const box = document.getElementById(`${formId}-amount`);
    box?.closest('.sheet__body')?.scrollTo({ top: 0 });
    box?.focus({ preventScroll: true });
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const days = [
    ['today', today],
    ['yesterday', addDays(today, -1)],
  ];

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t(expense ? 'expenses.editTitle' : 'expenses.add')}
      description={t('expenses.formHint')}
      footer={
        <>
          <Button variant="secondary" className={expense ? '' : 'exp-cancel'} onClick={onClose} disabled={Boolean(saving)}>
            {t('common.cancel')}
          </Button>
          {!expense && (
            <Button variant="secondary" className="exp-another" loading={saving === 'another'} disabled={Boolean(saving)} onClick={() => submit(true)}>
              {t('expenses.saveAnother')}
            </Button>
          )}
          <Button type="submit" form={formId} loading={saving === 'one'} disabled={Boolean(saving)}>
            {t(expense ? 'common.save' : 'expenses.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="form exp-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
      >
        {added && (
          <p className="exp-added" role="status">
            <CircleCheck size={18} strokeWidth={2} aria-hidden="true" />
            <span>{t('expenses.addedOne', { name: options.label('expense_category', added.category), value: show.money(added.amount) })}</span>
          </p>
        )}
        <div className="exp-amount" style={{ '--chars': Math.max(form.amount.length, 6) }}>
          <MoneyField
            id={`${formId}-amount`}
            label={t('expenses.fields.amount')}
            hint={VAT_COUNTRIES.includes(company.country) ? t('expenses.fields.vatHint') : null}
            currency={currency}
            value={form.amount}
            onChange={(e) => set('amount', e.target.value)}
            error={err('amount')}
            data-autofocus
          />
        </div>
        <OptionChips kind="expense_category" iconOf={categoryIcon} label={t('expenses.fields.category')} value={form.category} onChange={(v) => set('category', v)} error={err('category')} />
        {form.category === MARKETING && (
          <div className="exp-reveal">
            <OptionChips kind="lead_source" label={t('expenses.fields.source')} hint={t('expenses.fields.sourceHint')} value={form.source} onChange={(v) => set('source', v)} error={err('source')} allowClear />
          </div>
        )}
        <div className="exp-date">
          <DayTile day={typed} className="day-tile--big" />
          <DateField
            label={t('expenses.fields.date')}
            min={FIRST_DAY}
            max={addDays(today, MAX_DAYS_AHEAD)}
            value={form.spentOn}
            onChange={(e) => set('spentOn', e.target.value)}
            error={err('spentOn')}
          />
          <div className="chips" role="group" aria-label={t('expenses.fields.date')}>
            {days.map(([key, date]) => (
              <button key={key} type="button" className={`chip${form.spentOn === date ? ' is-on' : ''}`} aria-pressed={form.spentOn === date} onClick={() => set('spentOn', date)}>
                <span>{t(`jobs.day.${key}`)}</span>
              </button>
            ))}
          </div>
          {typed && <WhenItCounts day={typed} today={today} />}
        </div>
        <div className="exp-paid">
          <TextField
            label={t('expenses.fields.paidTo')}
            extra={optional}
            icon={Store}
            placeholder={t('expenses.fields.paidToPlaceholder')}
            maxLength={MAX_PAID_TO}
            autoComplete="off"
            value={form.paidTo}
            onChange={(e) => set('paidTo', e.target.value)}
            error={err('paidTo')}
          />
          {payees.length > 0 && (
            <div className="exp-paid__names" role="group" aria-label={t('expenses.fields.paidBefore')}>
              {payees.map((name) => (
                <button key={name} type="button" className="chip chip--name" onClick={() => set('paidTo', name)}>
                  <span>{name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <TextAreaField
          label={t('expenses.fields.note')}
          extra={optional}
          placeholder={t('expenses.fields.notePlaceholder')}
          maxLength={MAX_NOTE}
          rows={2}
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
          error={err('note')}
        />
        {same && <Alert kind="info">{t('expenses.same', { name: options.label('expense_category', same.category), value: show.money(same.amount), date: show.day(same.spentOn) })}</Alert>}
        <ProfitChanges changes={changes} />
      </form>
    </Drawer>
  );
}
