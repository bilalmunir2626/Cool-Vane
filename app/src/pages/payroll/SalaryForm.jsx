// One person's salary: a raise from a month on, a correction of a salary, or back on payroll after a stop.
// Older months always keep the salary they had.
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { DateField, SelectField } from '../../components/Fields.jsx';
import { Alert } from '../../components/Ui.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { addMonths } from '../../lib/months.js';
import { MONTHS_AHEAD, changedMonths, firstMonthOf, lostItems, sameTerms, stopOf, termsIn, termsToForm, upcoming, validateChange } from '../../lib/payroll.js';
import { LostItems, ProfitChanges, SalaryFields, monthsBack, showFirstError, useErrorText, useShow } from './PayrollBits.jsx';

/** The month a new salary most likely starts in. */
function suggestedMonth(mode, person, now, ctx) {
  if (mode === 'back') {
    const back = addMonths(stopOf(person).lastMonth, 1);
    return back > now.month ? back : now.month;
  }
  // A raise: the next salary that has not come off the profit yet.
  return upcoming(person, ctx)?.month || now.month;
}

/**
 * mode: "change" (a raise), "edit" (correct the salary that starts in fromMonth) or "back" (paid again after a stop).
 * onSave(checked) returns true when saved.
 */
export default function SalaryForm({ open, mode, person, name, fromMonth, now, onClose, onSave }) {
  const { t } = useI18n();
  const { company, monthStart } = useAuth();
  const show = useShow();
  const formId = useId();
  const currency = company.currency;
  const ctx = { startDay: monthStart, today: now.today };
  const [form, setForm] = useState(null);
  const [result, setResult] = useState({});
  const [saving, setSaving] = useState(false);
  const err = useErrorText(result);

  useEffect(() => {
    if (!open || !person) return;
    const month = mode === 'edit' ? fromMonth : suggestedMonth(mode, person, now, ctx);
    const row = mode === 'edit' ? person.terms.find((x) => x.fromMonth === month) : termsIn(person, month) || person.terms[person.terms.length - 1];
    setForm({ ...termsToForm(row, currency), fromMonth: month, since: person.since });
    setResult({});
    setSaving(false);
  }, [open, person, mode, fromMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person || !form) return null;

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    // A message about one month can depend on any box, so every change clears the ones about amounts.
    setResult((r) => (r.errors ? { ...r, errors: { ...r.errors, [key]: undefined, basic: key === 'fromMonth' || key === 'basic' ? undefined : r.errors.basic } } : r));
  };

  const first = firstMonthOf(person);
  const isFirst = form.fromMonth === first;
  const checked = validateChange(form, person, { currency, ...ctx });
  const inForce = termsIn(person, form.fromMonth);
  const same = Boolean(checked.after && inForce && !checked.since && sameTerms(inForce, checked.terms));
  const changes = checked.after ? changedMonths(person, checked.after, ctx) : [];
  const next = checked.after && !same ? upcoming(checked.after, ctx) : null;
  const replaces = mode !== 'edit' && person.terms.some((x) => x.fromMonth === form.fromMonth && !x.stopped);

  // A raise can start in any month up to the last salary; someone coming back starts after it.
  const stop = stopOf(person);
  const earliest = mode === 'back' && stop ? addMonths(stop.lastMonth, 1) : first;
  const latest = mode === 'change' && stop ? stop.lastMonth : [addMonths(now.month, MONTHS_AHEAD), earliest].sort().pop();
  const months = monthsBack(earliest, latest).map((m) => ({ value: m, label: show.month(m) }));

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (checked.errors) {
      setResult(checked);
      showFirstError();
      return;
    }
    if (same) return onClose();
    setSaving(true);
    const ok = await onSave(person, checked);
    if (!ok) setSaving(false);
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t(`payroll.salary.${mode}Title`)}
      description={mode === 'edit' && !isFirst ? t('payroll.salary.editFrom', { name, month: show.month(form.fromMonth) }) : name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {t('payroll.salary.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        {mode === 'edit' ? (
          isFirst && <DateField label={t('payroll.form.since')} hint={t('payroll.form.sinceHint')} value={form.since} onChange={(e) => set('since', e.target.value)} error={err('since')} />
        ) : (
          <SelectField
            label={t(mode === 'back' ? 'payroll.salary.backFrom' : 'payroll.salary.from')}
            hint={t(mode === 'back' ? 'payroll.salary.backHint' : 'payroll.salary.fromHint')}
            options={months}
            value={form.fromMonth}
            onChange={(e) => set('fromMonth', e.target.value)}
            error={err('fromMonth')}
          />
        )}
        {replaces && <Alert kind="info">{t(isFirst ? 'payroll.salary.replacesFirst' : 'payroll.salary.replaces', { month: show.month(form.fromMonth) })}</Alert>}
        <SalaryFields form={form} set={set} err={err} month={form.fromMonth > now.month ? form.fromMonth : now.month} />
        {checked.after && <LostItems items={lostItems(person, checked.after)} />}
        <ProfitChanges changes={changes} />
        {next && (
          <p className="pay-next">
            {t('payroll.form.next', { name, value: show.money(next.cost), month: show.month(next.month), date: show.day(next.off) })}
          </p>
        )}
      </form>
    </Modal>
  );
}
