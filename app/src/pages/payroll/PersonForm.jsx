// "Add to payroll": someone from your team, or someone new. The salary then comes off the profit by itself every month.
import { useEffect, useId, useMemo, useState } from 'react';
import { BriefcaseBusiness, UserPlus, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { DateField, PhoneField, SearchField, TextField } from '../../components/Fields.jsx';
import { Button, Drawer, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { monthLabel, monthOf } from '../../lib/months.js';
import {
  MAX_JOB_TITLE,
  changedMonths,
  draftPerson,
  emptyTermsForm,
  firstMonthFor,
  matchesPerson,
  payDates,
  readPart,
  salaryOf,
  sinceError,
  typedTerms,
  upcoming,
  usualPayDay,
  validatePerson,
  workedShare,
} from '../../lib/payroll.js';
import { emptyStaffForm, sortStaff } from '../../lib/staff.js';
import { PartChoice, PersonCell, ProfitChanges, SalaryFields, showFirstError, useErrorText, useShow } from './PayrollBits.jsx';

const SEARCH_FROM = 6; // the search box appears when the list is longer than this

function emptyForm({ company, staff, people, since, person }) {
  return {
    ...emptyStaffForm(staff, company.country),
    ...emptyTermsForm({ payDay: usualPayDay(people), timing: company.salary_timing === 'next' ? 'next' : 'same' }),
    isNew: false,
    staffId: person?.id || '',
    jobTitle: person?.job_title || '',
    isTechnician: false,
    since,
    firstChoice: '',
    firstAmount: '',
  };
}

/** Pick someone from the team who is not on payroll yet. */
function TeamPicker({ choices, onPick, onNew, error }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const found = choices.filter((s) => matchesPerson(s, query));
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <span className="field__label">{t('payroll.form.fromTeam')}</span>
      {choices.length > SEARCH_FROM && <SearchField value={query} onChange={setQuery} placeholder={t('payroll.searchPlaceholder')} />}
      {error && <p className="field__error">{error}</p>}
      <ul className="pick-list pay-picks">
        {found.map((s) => (
          <li key={s.id}>
            <button type="button" className="pick-list__item" onClick={() => onPick(s)}>
              <PersonCell staff={s} />
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="pick-list__item pay-picks__new" onClick={onNew}>
            <span className="pay-person">
              <span className="pay-picks__icon" aria-hidden="true">
                <UserPlus size={17} strokeWidth={1.9} />
              </span>
              <span className="pay-person__text">
                <span className="cell-strong">{t('payroll.form.newPerson')}</span>
                <span className="pay-person__meta">{t('payroll.form.newPersonHint')}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>
    </div>
  );
}

/**
 * staff: the whole team. people: who is on payroll already. person: someone from the team already picked, or null.
 * onSave(checked) saves and returns true, or an error (the form then stays open).
 */
export default function PersonForm({ open, person, staff, people, now, onClose, onSave }) {
  const { t, lang } = useI18n();
  const { company, monthStart } = useAuth();
  const toast = useToast();
  const show = useShow();
  const formId = useId();
  const switchId = useId();
  const currency = company.currency;
  const { today } = now;
  const ctx = { startDay: monthStart, today };

  const [form, setForm] = useState(() => emptyForm({ company, staff, people, since: now.first, person }));
  const [result, setResult] = useState({}); // the last failed check
  const [saving, setSaving] = useState(false);

  const onPayroll = useMemo(() => new Set(people.map((p) => p.id)), [people]);
  const choices = useMemo(() => sortStaff(staff.filter((s) => !onPayroll.has(s.id))), [staff, onPayroll]);

  useEffect(() => {
    if (!open) return;
    const empty = emptyForm({ company, staff, people, since: now.first, person });
    setForm({ ...empty, isNew: !person && choices.length === 0 });
    setResult({});
    setSaving(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const err = useErrorText(result);
  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setResult((r) => {
      if (!r.errors) return r;
      const errors = { ...r.errors };
      for (const key of Object.keys(patch)) delete errors[key];
      return { ...r, errors };
    });
  };
  const set = (key, value) => change({ [key]: value });
  const onInput = (key) => (e) => set(key, e.target.value);

  const picked = form.staffId ? staff.find((s) => s.id === form.staffId) : null;
  const who = form.isNew ? form.name.trim() : picked?.name;

  // The start: which month has the first salary, was it fully worked, and what it does to past months.
  const terms = typedTerms(form, currency);
  const startKnown = terms.payDay > 0 && !sinceError(form.since, today);
  const startMonth = startKnown ? monthOf(form.since, monthStart) : null;
  const firstMonth = startKnown ? firstMonthFor(form.since, terms, monthStart) : null;
  const share = startKnown ? workedShare(firstMonth, monthStart, { from: form.since }) : null;
  const part = share ? readPart({ choice: form.firstChoice, typed: form.firstAmount }, { normal: salaryOf(terms), share, currency }) : { amount: null };
  const draft = startKnown && salaryOf(terms) > 0 && part.amount !== undefined ? draftPerson({ since: form.since, terms, firstMonth, firstAmount: part.amount }) : null;
  const changes = draft ? changedMonths(null, draft, ctx) : [];
  const next = draft ? upcoming(draft, ctx) : null;

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const checked = validatePerson(form, { currency, staff, onPayroll, today, startDay: monthStart });
    if (checked.errors) {
      setResult(checked);
      showFirstError();
      return;
    }
    setSaving(true);
    const failed = await onSave(checked);
    if (!failed) return;
    setSaving(false);
    // Someone else added the same name a moment ago.
    if (failed.code === '23505') {
      setResult({ errors: { name: 'errors.duplicateName' } });
      showFirstError();
    } else toast.error(t('toast.saveFailed'), t(errorKey(failed)));
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const label = firstMonth && monthLabel(firstMonth, monthStart, lang);

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t('payroll.add')}
      description={t('payroll.form.addHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {t('payroll.add')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form job-form" onSubmit={submit} noValidate>
        <section className="form-section">
          <h3 className="form-section__title">{t('payroll.form.person')}</h3>
          {picked ? (
            <div className="picked-customer">
              <PersonCell staff={picked} />
              <button type="button" className="link-btn picked-customer__change" onClick={() => change({ staffId: '', jobTitle: '' })}>
                {t('payroll.form.change')}
              </button>
            </div>
          ) : form.isNew ? (
            <>
              <TextField
                label={t('staff.name')}
                icon={UserRound}
                placeholder={t('staff.namePlaceholder')}
                maxLength={80}
                autoComplete="off"
                value={form.name}
                onChange={onInput('name')}
                error={err('name')}
                autoFocus
              />
              {/* The name is already in the team and not on payroll: use that person instead of adding them twice. */}
              {result.errors?.name === 'payroll.errors.inTeam' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="pay-use-team"
                  onClick={() => change({ isNew: false, staffId: result.sameName.id, jobTitle: result.sameName.job_title || form.jobTitle, name: '' })}
                >
                  {t('payroll.form.useTeam', { name: result.sameName.name })}
                </Button>
              )}
              <PhoneField
                label={t('leads.fields.phone')}
                extra={optional}
                country={form.phoneCountry || company.country}
                onCountryChange={(c) => set('phoneCountry', c)}
                value={form.phone}
                onChange={onInput('phone')}
                error={err('phone')}
              />
            </>
          ) : (
            <TeamPicker
              choices={choices}
              error={err('staffId')}
              onPick={(s) => change({ staffId: s.id, jobTitle: s.job_title || '' })}
              onNew={() => change({ isNew: true, staffId: '' })}
            />
          )}

          {(picked || form.isNew) && (
            <TextField
              label={t('payroll.form.jobTitle')}
              extra={optional}
              icon={BriefcaseBusiness}
              placeholder={t('payroll.form.jobTitlePlaceholder')}
              maxLength={MAX_JOB_TITLE}
              autoComplete="off"
              value={form.jobTitle}
              onChange={onInput('jobTitle')}
              error={err('jobTitle')}
            />
          )}
          {form.isNew && (
            <>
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
              {choices.length > 0 && (
                <button type="button" className="link-btn pay-more" onClick={() => change({ isNew: false, name: '' })}>
                  {t('payroll.form.backToTeam')}
                </button>
              )}
            </>
          )}
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('payroll.form.salary')}</h3>
          <SalaryFields form={form} set={set} err={err} month={now.month} />
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('payroll.form.start')}</h3>
          <DateField label={t('payroll.form.since')} hint={t('payroll.form.sinceHint')} value={form.since} onChange={(e) => set('since', e.target.value)} error={err('since')} />
          {firstMonth && (
            <p className="pay-example">
              {t('payroll.form.firstMonth', { month: label.span ? `${label.name} (${label.span})` : label.name, date: show.day(payDates(firstMonth, terms, monthStart).off) })}
              {firstMonth !== startMonth && ` ${t('payroll.form.firstMoved', { month: show.month(startMonth) })}`}
            </p>
          )}
          {share && (
            <PartChoice
              label={t('payroll.form.firstSalary', { month: show.month(firstMonth) })}
              hint={t('payroll.form.firstSalaryHint')}
              choice={form.firstChoice}
              typed={form.firstAmount}
              onChoice={(v) => set('firstChoice', v)}
              onTyped={(v) => set('firstAmount', v)}
              normal={salaryOf(terms)}
              share={share}
              choiceError={err('firstChoice')}
              amountError={err('firstAmount')}
            />
          )}
          <ProfitChanges changes={changes} title={t('payroll.form.pastMonths')} />
          {next && (
            <p className="pay-next">
              {t('payroll.form.next', { name: who || t('payroll.form.thisPerson'), value: show.money(next.cost), month: show.month(next.month), date: show.day(next.off) })}
            </p>
          )}
        </section>
      </form>
    </Drawer>
  );
}
