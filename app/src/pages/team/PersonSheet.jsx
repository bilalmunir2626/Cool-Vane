// One person in the team: their name and phone, what they may open, a new password link, and turning access off.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { KeyRound, UserRound, UserX } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PhoneField, SelectField, TextField } from '../../components/Fields.jsx';
import { Button, ConfirmDialog, Drawer, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { nextColor, sortStaff, takesJobs } from '../../lib/staff.js';
import { MAX_NAME, ROLES, canManage, changedAccess, freeStaff, toTeamForm, validateTeamForm } from '../../lib/team.js';
import { countOpenJobs, updateMember } from '../../lib/teamApi.js';
import { usePayroll } from '../../lib/usePayroll.js';
import { stopOf } from '../../lib/payroll.js';
import { showFirstError } from '../payroll/PayrollBits.jsx';
import { AccessFields, Email, RoleBadge, useSees, useWhen } from './TeamBits.jsx';

/**
 * person: from the team list. team: { members, invites }. staff: everyone in the staff list.
 * onChanged(): saved, or someone else was first: resolves to the new team list.
 */
export default function PersonSheet({ open, person, team, staff, linkBusy, onClose, onChanged, onPassword, onTurnOff }) {
  const { t, lang } = useI18n();
  const { company, user, role: myRole } = useAuth();
  const toast = useToast();
  const sees = useSees();
  const when = useWhen();
  const formId = useId();
  const alertRef = useRef(null);
  const defaults = { phoneCountry: company.country, lang };

  // The person as they were when the panel opened: a save is refused when someone else changed them since.
  const [base, setBase] = useState(person);
  const [form, setForm] = useState(() => (person ? toTeamForm(person, defaults) : null));
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState(null);
  const [saving, setSaving] = useState(false);

  function start(from) {
    setBase(from);
    setForm(toTeamForm(from, defaults));
    setErrors({});
  }
  useEffect(() => {
    if (!open || !person) return;
    start(person);
    setFailed(null);
    setSaving(false);
  }, [open, person?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Who they are on the calendar: a technician without a login, or the one they are now.
  const names = useMemo(() => (base ? sortStaff(freeStaff(staff, team, base.staff_id)).filter((s) => s.id === base.staff_id || takesJobs(s)) : []), [staff, team, base]);

  if (!base || !form) return null;

  const you = base.user_id === user?.id;
  const manages = !you && canManage(myRole, base.role);
  const canEdit = you || manages;
  const roles = ROLES.filter((r) => canManage(myRole, r));
  const name = base.name || base.email;

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setFailed(null);
    setErrors((old) => {
      const next = { ...old };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  };
  const err = (key) => errors[key] && t(errors[key]);

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const checked = validateTeamForm(form);
    if (checked.errors) {
      setErrors(checked.errors);
      showFirstError();
      return;
    }
    const changes = changedAccess(base, checked.person);
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      // Someone who becomes a technician also gets a colour on the calendar.
      await updateMember(company.id, base, 'role' in changes ? { ...changes, color: nextColor(staff) } : changes);
      toast.success(t('team.person.saved', { name: checked.person.name }));
      onChanged();
      onClose();
    } catch (error) {
      const latest = (await onChanged())?.members.find((m) => m.user_id === base.user_id);
      // Someone else changed them first: show the person as they are now.
      if (latest && errorKey(error) === 'errors.memberChanged') start(latest);
      setFailed(error);
      requestAnimationFrame(() => alertRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    }
    setSaving(false);
  }

  let note = null;
  if (you) note = t('team.person.ownHint');
  else if (base.role === 'owner') note = t('team.person.ownerHint');
  else if (!manages) note = t('team.person.adminHint');

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={name}
      description={base.name ? <Email address={base.email} /> : undefined}
      footer={
        canEdit ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form={formId} loading={saving}>
              {t('common.save')}
            </Button>
          </>
        ) : undefined
      }
    >
      <form id={formId} className="form job-form" onSubmit={save} noValidate>
        {failed && (
          <p className="alert alert--error" role="alert" ref={alertRef}>
            {t(errorKey(failed))}
          </p>
        )}
        {note && <p className="lead-detail__note">{note}</p>}

        {canEdit && (
          <section className="form-section">
            <h3 className="form-section__title">{t('team.person.details')}</h3>
            <TextField label={t('staff.name')} icon={UserRound} maxLength={MAX_NAME} autoComplete="off" value={form.name} onChange={(e) => change({ name: e.target.value })} error={err('name')} />
            <PhoneField
              label={t('team.form.phone')}
              extra={<span className="field__optional">{t('leads.fields.optional')}</span>}
              country={form.phoneCountry}
              onCountryChange={(c) => change({ phoneCountry: c, phone: form.phone })}
              value={form.phone}
              onChange={(e) => change({ phone: e.target.value })}
              error={err('phone')}
            />
          </section>
        )}

        <section className="form-section">
          <h3 className="form-section__title">{t('team.person.access')}</h3>
          {manages ? (
            <>
              <AccessFields form={form} change={change} roles={roles} error={err('sections')} />
              {form.role === 'technician' && (
                <SelectField
                  label={t('team.form.calendarName')}
                  hint={t('team.form.calendarHint')}
                  value={form.staffId}
                  onChange={(e) => change({ staffId: e.target.value })}
                  options={[
                    // Without a name on the calendar, saving makes one.
                    ...(base.staff_id && names.some((s) => s.id === base.staff_id) ? [] : [{ value: '', label: t('team.form.calendarNew', { name: form.name.trim() || name }) }]),
                    ...names.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              )}
            </>
          ) : (
            <p className="team-access__own">
              <RoleBadge role={base.role} />
              <span>{sees(base)}</span>
            </p>
          )}
        </section>

        <section className="form-section">
          <h3 className="form-section__title">{t('team.person.signIn')}</h3>
          <dl className="ledger ledger--plain pay-ledger">
            <div className="ledger__row">
              <dt>{t('team.person.signsInWith')}</dt>
              <dd>
                <Email address={base.email} />
              </dd>
            </div>
            <div className="ledger__row">
              <dt>{t('team.person.joinedOn')}</dt>
              <dd>{when.day(base.joined_at)}</dd>
            </div>
          </dl>
          {manages && (
            <>
              <div className="team-act">
                <span className="team-act__text">
                  <span className="field__label">{t('team.person.forgot')}</span>
                  <span className="field__hint">{t('team.person.forgotHint')}</span>
                </span>
                <Button size="sm" variant="secondary" icon={KeyRound} loading={linkBusy} onClick={() => onPassword(base)}>
                  {t('team.person.newPassword')}
                </Button>
              </div>
              <div className="team-act">
                <span className="team-act__text">
                  <span className="field__label">{t('team.person.leaving')}</span>
                  <span className="field__hint">{t('team.person.leavingHint')}</span>
                </span>
                <Button size="sm" variant="secondary" className="btn--danger-text" icon={UserX} onClick={() => onTurnOff(base)}>
                  {t('team.person.turnOff')}
                </Button>
              </div>
            </>
          )}
        </section>
      </form>
    </Drawer>
  );
}

const pluralRules = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** "Turn off access?" with what is easy to forget: planned jobs, the calendar and the salary. */
export function TurnOffDialog({ open, person, staff, busy, onClose, onConfirm }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const payroll = usePayroll();
  const [jobs, setJobs] = useState(0);
  const [offCalendar, setOffCalendar] = useState(true);

  const linked = person?.staff_id ? staff.find((s) => s.id === person.staff_id) : null;
  const onCalendar = Boolean(linked && takesJobs(linked));
  const paid = linked && payroll.byId.get(linked.id);

  useEffect(() => {
    if (!open) return undefined;
    setOffCalendar(true);
    setJobs(0);
    if (!onCalendar) return undefined;
    let on = true;
    // Only a reminder: without internet it is left out.
    countOpenJobs(company.id, linked.id).then(
      (n) => on && setJobs(n),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [open, person?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = person?.name || person?.email || '';
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => onConfirm({ offCalendar: onCalendar && offCalendar })}
      loading={busy}
      tone="danger"
      title={t('team.turnOff.title', { name })}
      message={t('team.turnOff.text')}
      confirmLabel={t('team.turnOff.confirm')}
    >
      {(onCalendar || (paid && !stopOf(paid))) && (
        <div className="team-off">
          {jobs > 0 && (
            <p className="alert alert--warn" role="status">
              {t(`team.turnOff.jobs.${pluralRules[lang].select(jobs)}`, { count: jobs })}
            </p>
          )}
          {paid && !stopOf(paid) && (
            <p className="alert alert--warn" role="status">
              {t('team.turnOff.payroll', { name })}
            </p>
          )}
          {onCalendar && (
            <label className="stock-sheet__check">
              <input type="checkbox" checked={offCalendar} onChange={(e) => setOffCalendar(e.target.checked)} />
              <span>
                <span className="stock-sheet__check-title">{t('team.turnOff.offCalendar', { name: linked.name })}</span>
              </span>
            </label>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
