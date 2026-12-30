// "Technicians": add the people you send to jobs, pick their colour, take them off the calendar.
// Nobody is ever deleted here, so old jobs always keep the name of who did them.
// Office staff who are only on payroll are not in this list, but they can be put on the calendar.
import { useRef, useState } from 'react';
import { CalendarPlus, Pencil, Plus, UserRound, Users } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PhoneField, TextField } from '../../components/Fields.jsx';
import { Button, Drawer, EmptyState, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatPhone } from '../../lib/countries.js';
import { STAFF_COLORS, emptyStaffForm, findSameName, isTechnician, sortStaff, staffToForm, takesJobs, validateStaff } from '../../lib/staff.js';
import { useStaff } from '../../lib/useStaff.js';
import { StillPaid, StillSignsIn } from '../team/TeamBits.jsx';
import { TechAvatar } from './DispatchBits.jsx';

function saveError(err) {
  if (err?.code === '23505') return 'errors.duplicateName';
  return errorKey(err);
}

function ColorPicker({ value, onChange }) {
  const { t } = useI18n();
  return (
    <fieldset className="field color-field">
      <legend className="field__label">{t('staff.color')}</legend>
      <div className="color-picker" role="radiogroup" aria-label={t('staff.color')}>
        {STAFF_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={t(`staff.colors.${c}`)}
            title={t(`staff.colors.${c}`)}
            className={`color-dot tech--${c}${value === c ? ' is-on' : ''}`}
            onClick={() => onChange(c)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Add or edit one technician. */
function StaffForm({ initial, editing = null, onDone, onCancel }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const toast = useToast();
  const staff = useStaff();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key, v) => {
    setForm((f) => ({ ...f, [key]: v }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  // Typed the name of someone from the office: they are never added twice, only put on the calendar.
  const same = !editing && errors.name === 'errors.duplicateName' ? findSameName(staff.items, form.name) : null;
  const office = same && !isTechnician(same) ? same : null;

  async function putOnCalendar() {
    setBusy(true);
    try {
      const saved = await staff.update(office.id, { is_technician: true, active: true, color: form.color });
      toast.success(t('staff.nowOnCalendar', { name: saved.name }));
      onDone(saved);
    } catch (err) {
      setBusy(false);
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const result = validateStaff(form, staff.items, editing?.id || null);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setBusy(true);
    try {
      const saved = editing ? await staff.update(editing.id, result.row) : await staff.add(result.row);
      toast.success(t(editing ? 'staff.updated' : 'staff.added', { name: saved.name }));
      onDone(saved);
    } catch (err) {
      setBusy(false);
      const key = saveError(err);
      if (key === 'errors.duplicateName') setErrors({ name: key });
      else toast.error(t('toast.saveFailed'), t(key));
    }
  }

  return (
    <form className="staff-form fade-in" onSubmit={submit} noValidate>
      <TextField
        label={t('staff.name')}
        icon={UserRound}
        placeholder={t('staff.namePlaceholder')}
        maxLength={80}
        autoComplete="off"
        value={form.name}
        onChange={(e) => set('name', e.target.value)}
        error={errors.name && t(office ? 'staff.inOffice' : errors.name, { name: office?.name })}
        data-autofocus
        autoFocus
      />
      {office && (
        <Button variant="secondary" size="sm" icon={CalendarPlus} onClick={putOnCalendar} loading={busy} className="staff-form__office">
          {t('staff.putOnCalendar', { name: office.name })}
        </Button>
      )}
      <PhoneField
        label={t('leads.fields.phone')}
        extra={<span className="field__optional">{t('leads.fields.optional')}</span>}
        country={form.phoneCountry || company.country}
        onCountryChange={(c) => set('phoneCountry', c)}
        value={form.phone}
        onChange={(e) => set('phone', e.target.value)}
        error={errors.phone && t(errors.phone)}
      />
      <ColorPicker value={form.color} onChange={(c) => set('color', c)} />
      <div className="staff-form__actions">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={busy}>
          {editing ? t('common.save') : t('staff.add')}
        </Button>
      </div>
    </form>
  );
}

function StaffRow({ person, canManage, onEdit }) {
  const { t } = useI18n();
  const toast = useToast();
  const staff = useStaff();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const row = await staff.update(person.id, { active: !person.active });
      toast.success(t(row.active ? 'staff.backOn' : 'staff.takenOff', { name: row.name }));
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`staff-row${person.active ? '' : ' is-off'}`}>
      <TechAvatar staff={person} size={36} />
      <span className="staff-row__text">
        <span className="cell-strong">{person.name}</span>
        <span className="staff-row__meta">{person.phone ? <bdi dir="ltr">{formatPhone(person.phone)}</bdi> : t('staff.noPhone')}</span>
        {/* Easy to forget when someone leaves */}
        {!person.active && <StillPaid staffId={person.id} className="staff-row__paid" />}
        {!person.active && <StillSignsIn staffId={person.id} className="staff-row__paid" />}
      </span>
      {canManage && (
        <span className="staff-row__actions">
          <button type="button" className="icon-btn" onClick={() => onEdit(person)} aria-label={t('staff.edit', { name: person.name })} title={t('common.edit')}>
            <Pencil size={16} aria-hidden="true" />
          </button>
          <label className={`switch${busy ? ' is-busy' : ''}`} title={t('staff.onCalendar')}>
            <input type="checkbox" role="switch" checked={person.active} disabled={busy} onChange={toggle} aria-label={t('staff.onCalendarFor', { name: person.name })} />
            <span className="switch__track" aria-hidden="true">
              <span className="switch__thumb" />
            </span>
          </label>
        </span>
      )}
    </li>
  );
}

export default function StaffSheet({ open, onClose, canManage }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const staff = useStaff();
  const [mode, setMode] = useState(null); // null | 'add' | person being edited
  const boxRef = useRef(null);

  const list = sortStaff(staff.technicians);
  const active = list.filter(takesJobs);
  const off = list.filter((s) => !takesJobs(s));
  const close = () => {
    setMode(null);
    onClose();
  };
  // The form goes away together with the button that was pressed: keep the keyboard in the panel (Escape closes it).
  const closeForm = () => {
    setMode(null);
    boxRef.current?.closest('.sheet__panel')?.focus({ preventScroll: true });
  };

  const renderRow = (person) =>
    mode && mode !== 'add' && mode.id === person.id ? (
      <li key={person.id} className="staff-row staff-row--editing">
        <StaffForm initial={staffToForm(person, company.country)} editing={person} onDone={closeForm} onCancel={closeForm} />
      </li>
    ) : (
      <StaffRow key={person.id} person={person} canManage={canManage} onEdit={setMode} />
    );

  return (
    <Drawer open={open} onClose={close} title={t('staff.title')} description={t('staff.subtitle')}>
      <div className="staff-sheet" ref={boxRef}>
        {canManage &&
          (mode === 'add' ? (
            <div className="staff-row staff-row--editing">
              <StaffForm initial={emptyStaffForm(staff.technicians, company.country)} onDone={closeForm} onCancel={closeForm} />
            </div>
          ) : (
            <Button variant="secondary" icon={Plus} onClick={() => setMode('add')} className="staff-sheet__add">
              {t('staff.add')}
            </Button>
          ))}

        {!staff.ready ? (
          <ul className="staff-list" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li className="staff-row" key={i}>
                <Skeleton width={36} height={36} radius={999} />
                <span className="staff-row__text">
                  <Skeleton width={`${40 + i * 12}%`} height={14} />
                  <Skeleton width="30%" height={12} />
                </span>
              </li>
            ))}
          </ul>
        ) : list.length === 0 && mode !== 'add' ? (
          <EmptyState compact icon={Users} title={t('staff.emptyTitle')} text={t(canManage ? 'staff.emptyText' : 'staff.emptyTextReadOnly')} />
        ) : (
          <>
            {active.length > 0 && <ul className="staff-list">{active.map(renderRow)}</ul>}
            {off.length > 0 && (
              <section className="staff-off">
                <h3 className="lead-detail__label">{t('staff.offTitle')}</h3>
                <p className="field__hint">{t('staff.offHint')}</p>
                <ul className="staff-list">{off.map(renderRow)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
