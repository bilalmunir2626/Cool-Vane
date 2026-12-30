// Settings > Month and salaries: the day the company's month starts, and how salaries are usually paid.
// The start day changes how every month is counted, also past ones, so it is only saved after a warning.
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { supabase } from '../lib/supabase.js';
import { errorKey } from '../lib/authErrors.js';
import { MAX_START_DAY, companyMonth } from '../lib/months.js';
import { formatDateKey, formatMonth } from '../lib/time.js';
import { SelectField } from '../components/Fields.jsx';
import { Alert } from '../components/Ui.jsx';
import { Button, ConfirmDialog, useToast } from '../components/ui/index.js';
import { ChoiceCards } from './payroll/PayrollBits.jsx';
import '../styles/invoices.css';
import '../styles/payroll.css';

export default function MonthSettings() {
  const { t, lang } = useI18n();
  const { company, role, timeZone, monthStart, reloadMembership } = useAuth();
  const toast = useToast();
  const canEdit = role === 'owner' || role === 'admin';
  // Before 12_payroll.sql has been run there is nowhere to save this.
  const missing = company.month_start_day === undefined;
  const savedTiming = company.salary_timing === 'next' ? 'next' : 'same';

  const [startDay, setStartDay] = useState(String(monthStart));
  const [timing, setTiming] = useState(savedTiming);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setStartDay(String(monthStart));
    setTiming(savedTiming);
  }, [monthStart, savedTiming]);

  const day = Number(startDay);
  const dayChanges = day !== monthStart;
  const { month, first, last } = companyMonth(timeZone, day);
  const longDay = (key) => formatDateKey(key, lang, { day: 'numeric', month: 'long', year: 'numeric' });
  const example = t('settings.month.example', { month: formatMonth(month, lang), first: longDay(first), last: longDay(last) });
  const days = Array.from({ length: MAX_START_DAY }, (_, i) => ({ value: String(i + 1), label: i === 0 ? t('settings.month.firstDay') : String(i + 1) }));

  function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (dayChanges) setAsking(true);
    else save();
  }

  async function save() {
    setSaving(true);
    const { data, error } = await supabase
      .from('companies')
      .update({ month_start_day: day, salary_timing: timing })
      .eq('id', company.id)
      .select('id')
      .maybeSingle();
    // No error and no row back: the database did not let this user change the company.
    if (error || !data) toast.error(t('toast.saveFailed'), t(error ? errorKey(error) : 'errors.notAllowed'));
    else {
      await reloadMembership();
      toast.success(t('toast.saved'));
    }
    setSaving(false);
    setAsking(false);
  }

  return (
    <form className="panel form" onSubmit={submit} noValidate>
      <div className="panel__head">
        <h2 className="panel__title">{t(canEdit ? 'settings.month.title' : 'payroll.month.label')}</h2>
      </div>
      <p className="panel__intro muted">{t('settings.month.text')}</p>
      {!canEdit && <Alert kind="info">{t('settings.companyHint')}</Alert>}
      {canEdit && missing && <Alert kind="info">{t('settings.month.missing')}</Alert>}

      <SelectField
        label={t('settings.month.startDay')}
        hint={`${example} ${t('settings.month.vatNote')}`}
        options={days}
        value={startDay}
        onChange={(e) => setStartDay(e.target.value)}
        disabled={!canEdit || missing || saving}
      />

      {canEdit && !missing && (
        <>
          <ChoiceCards
            label={t('settings.month.timing')}
            hint={t('settings.month.timingHint')}
            value={timing}
            onChange={setTiming}
            options={[
              { value: 'same', title: t('payroll.timing.same'), text: t('payroll.timing.sameHint') },
              { value: 'next', title: t('payroll.timing.next'), text: t('payroll.timing.nextHint') },
            ]}
          />
          <div className="form__actions">
            <Button type="submit" loading={saving && !asking}>
              {t('common.save')}
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={save}
        loading={saving}
        title={t('settings.month.askTitle')}
        message={t('settings.month.askText', { day })}
        confirmLabel={t('settings.month.askConfirm')}
      >
        <p className="pay-next">{example}</p>
      </ConfirmDialog>
    </form>
  );
}
