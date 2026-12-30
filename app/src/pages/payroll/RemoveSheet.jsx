// Taking someone off payroll. Two very different things, so both say exactly what they do before anything is saved:
// - Stop from now: past months stay as they are.
// - Delete all records: every salary goes, and the profit of past months changes (the list shows which).
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { DateField } from '../../components/Fields.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { addMonths } from '../../lib/months.js';
import { changedMonths, lastMonthFor, lostItems, stopOf, validateStop } from '../../lib/payroll.js';
import { isTechnician, takesJobs } from '../../lib/staff.js';
import { ChoiceCards, LostItems, PartChoice, ProfitChanges, showFirstError, useErrorText, useShow } from './PayrollBits.jsx';

/**
 * canDelete: owner or admin. Everyone else can only stop someone's salary.
 * onStop(person, checked, { offCalendar }) and onDelete(person) return true when done.
 */
export default function RemoveSheet({ open, person, staff, name, now, canDelete, onClose, onStop, onDelete }) {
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

  const stop = person ? stopOf(person) : null;
  useEffect(() => {
    if (!open || !person) return;
    setForm({ choice: canDelete ? '' : 'stop', lastDay: stop?.lastDay || today, lastChoice: '', lastAmount: '', offCalendar: true });
    setResult({});
    setSaving(false);
  }, [open, person]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person || !form) return null;

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setResult({});
  };

  const last = form.choice === 'stop' ? lastMonthFor(form.lastDay, person, ctx) : null;
  // A month that was worked to its end gets the full salary, unless another amount is chosen.
  const lastChoice = form.lastChoice || (last && !last.error && !last.share ? 'full' : '');
  const checked = form.choice === 'stop' ? validateStop({ ...form, lastChoice }, person, { currency, ...ctx }) : null;
  const canLeaveCalendar = Boolean(staff && takesJobs(staff) && form.lastDay && form.lastDay <= today);
  const gone = form.choice === 'all' ? changedMonths(person, null, ctx) : [];

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (!form.choice) {
      setResult({ errors: { choice: 'payroll.errors.choose' } });
      showFirstError();
      return;
    }
    if (checked?.errors) {
      setResult(checked);
      showFirstError();
      return;
    }
    setSaving(true);
    const ok = checked ? await onStop(person, checked, { offCalendar: canLeaveCalendar && form.offCalendar }) : await onDelete(person);
    if (!ok) setSaving(false);
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t('payroll.remove.title')}
      description={name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant={form.choice === 'all' ? 'danger' : 'primary'} loading={saving}>
            {t(form.choice === 'all' ? 'payroll.remove.all' : 'payroll.remove.stopSave')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        {canDelete ? (
          <ChoiceCards
            label={t('payroll.remove.question')}
            value={form.choice}
            onChange={(choice) => change({ choice })}
            error={err('choice')}
            options={[
              { value: 'stop', title: t(stop ? 'payroll.remove.changeStop' : 'payroll.remove.stop'), text: t('payroll.remove.stopHint') },
              { value: 'all', title: t('payroll.remove.all'), text: t('payroll.remove.allHint'), tone: 'danger' },
            ]}
          />
        ) : (
          <p className="pay-example">{t('payroll.remove.stopHint')}</p>
        )}

        {form.choice === 'stop' && (
          <div className="pay-step fade-in">
            <DateField label={t('payroll.remove.lastDay')} value={form.lastDay} onChange={(e) => change({ lastDay: e.target.value, lastChoice: '' })} error={err('lastDay')} />
            {last && !last.error && (
              <PartChoice
                label={t('payroll.remove.lastSalary', { month: show.month(last.lastMonth) })}
                choice={lastChoice}
                typed={form.lastAmount}
                onChoice={(v) => change({ lastChoice: v })}
                onTyped={(v) => change({ lastAmount: v })}
                normal={last.normal}
                share={last.share}
                choiceError={err('lastChoice')}
                amountError={err('lastAmount')}
              />
            )}
            {canLeaveCalendar && (
              <label className="stock-sheet__check">
                <input type="checkbox" checked={form.offCalendar} onChange={(e) => setForm((f) => ({ ...f, offCalendar: e.target.checked }))} />
                <span>
                  <span className="stock-sheet__check-title">{t('payroll.remove.offCalendar')}</span>
                  <span className="field__hint">{t('payroll.remove.offCalendarHint')}</span>
                </span>
              </label>
            )}
            {checked?.after && (
              <>
                <LostItems items={lostItems(person, checked.after)} />
                <ProfitChanges changes={changedMonths(person, checked.after, ctx)} />
                <p className="pay-next">{t('payroll.remove.after', { month: show.month(addMonths(checked.lastMonth, 1)) })}</p>
              </>
            )}
          </div>
        )}

        {form.choice === 'all' && (
          <div className="pay-step fade-in">
            {gone.length > 0 ? <ProfitChanges changes={gone} title={t('payroll.remove.months')} limit={12} /> : <p className="pay-example">{t('payroll.changes.none')}</p>}
            <p className="pay-example">{t(staff && isTechnician(staff) ? 'payroll.remove.staysTechnician' : 'payroll.remove.leavesTeam', { name })}</p>
            <p className="alert alert--error">{t('payroll.remove.forever')}</p>
          </div>
        )}
      </form>
    </Modal>
  );
}
