// Small pieces shared by the Team screens.
import { useCallback, useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChartColumn, Package, Receipt, ReceiptText, UserPlus, Users, Wallet } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { ChipGroup } from '../../components/Fields.jsx';
import { Badge } from '../../components/ui/index.js';
import { SECTION_KEYS, toggleSection } from '../../lib/access.js';
import { stopOf } from '../../lib/payroll.js';
import { PRESETS, ROLE_TONE, presetOf } from '../../lib/team.js';
import { formatDateTime, formatMoment } from '../../lib/time.js';
import { usePayroll } from '../../lib/usePayroll.js';
import { useTeam } from '../../lib/useTeam.js';
import { TechAvatar } from '../dispatch/DispatchBits.jsx';
import { ChoiceCards } from '../payroll/PayrollBits.jsx';

const ICONS = { leads: UserPlus, customers: Users, jobs: CalendarDays, parts: Package, invoices: Receipt, expenses: ReceiptText, payroll: Wallet, reports: ChartColumn };

export function RoleBadge({ role }) {
  const { t } = useI18n();
  return <Badge tone={ROLE_TONE[role]}>{t(`roles.${role}`)}</Badge>;
}

/** What someone can open, in a few words. */
export function useSees() {
  const { t } = useI18n();
  return useCallback(
    (person) => {
      if (person.role === 'owner' || person.role === 'admin') return t('team.sees.everything');
      if (person.role === 'technician') return t(person.hide_phones ? 'team.sees.ownJobsNoPhones' : 'team.sees.ownJobs');
      if (!person.sections) return t('team.sees.normal');
      if (person.sections.length === 0) return t('team.sees.nothing');
      return person.sections.map((s) => t(`team.sections.${s}`)).join(t('settings.options.separator'));
    },
    [t],
  );
}

/** A date is never broken over two lines. */
const whole = (date) => date.replace(/ /g, '\u00a0');

/** Dates the way these screens show them, in the company's time zone. */
export function useWhen() {
  const { lang } = useI18n();
  const { timeZone } = useAuth();
  return useMemo(
    () => ({
      day: (at) => whole(formatDateTime(at, timeZone, lang, { day: 'numeric', month: 'short', year: 'numeric' })),
      time: (at) => whole(formatMoment(at, timeZone, lang, { weekday: 'short', day: 'numeric', month: 'short' })),
    }),
    [lang, timeZone],
  );
}

/** An email address. Where the line is too short it goes on at the @, not in the middle of a word. */
export function Email({ address }) {
  const text = address || '';
  const at = Math.max(text.indexOf('@'), 0);
  return (
    <bdi dir="ltr">
      {text.slice(0, at)}
      <wbr />
      {text.slice(at)}
    </bdi>
  );
}

/** Avatar, name and one line under it. staff: the same person in the staff list, for their colour. */
export function TeamPerson({ name, meta, staff, you = false, badges = null, children }) {
  const { t } = useI18n();
  return (
    <span className="team-person">
      <TechAvatar staff={{ name, color: staff?.color || 'slate' }} size={36} />
      <span className="team-person__text">
        <span className="team-person__name">
          <span className="cell-strong">{name}</span>
          {you && <Badge tone="blue">{t('team.you')}</Badge>}
          {badges}
        </span>
        {meta && <span className="team-person__meta">{meta}</span>}
        {children}
      </span>
    </span>
  );
}

export function SwitchRow({ icon: Icon, title, hint, checked, onChange }) {
  const id = useId();
  return (
    <div className="team-switch">
      {Icon && (
        <span className={`team-switch__icon${checked ? ' is-on' : ''}`} aria-hidden="true">
          <Icon size={17} strokeWidth={1.8} />
        </span>
      )}
      <span className="team-switch__text">
        <label className="field__label" htmlFor={id}>
          {title}
        </label>
        {hint && (
          <span className="field__hint" id={`${id}-hint`}>
            {hint}
          </span>
        )}
      </span>
      <label className="switch">
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={onChange} aria-describedby={hint ? `${id}-hint` : undefined} />
        <span className="switch__track" aria-hidden="true">
          <span className="switch__thumb" />
        </span>
      </label>
    </div>
  );
}

/** The role, and what is switched on for this one person. change({ role, sections, hidePhones }) */
export function AccessFields({ form, change, roles, error }) {
  const { t } = useI18n();
  const { sections } = form;
  const priv = ['reports', 'payroll'].find((s) => sections.includes(s)); // the most private one that is on
  return (
    <>
      <ChoiceCards
        label={t('team.form.role')}
        value={form.role}
        onChange={(role) => change({ role })}
        options={roles.map((role) => ({ value: role, title: t(`roles.${role}`), text: t(`team.roleText.${role}`) }))}
      />
      {form.role === 'office' && (
        <div className={`team-access fade-in${error ? ' field--error' : ''}`}>
          <ChipGroup
            label={t('team.form.access')}
            options={Object.keys(PRESETS).map((key) => ({ value: key, label: t(`team.presets.${key}`) }))}
            value={presetOf(sections) || ''}
            onChange={(key) => change({ sections: PRESETS[key] })}
          />
          <div className="team-switches">
            {SECTION_KEYS.map((key) => (
              <SwitchRow
                key={key}
                icon={ICONS[key]}
                title={t(`team.sections.${key}`)}
                hint={t(`team.sectionHints.${key}`)}
                checked={sections.includes(key)}
                onChange={() => change({ sections: toggleSection(sections, key) })}
              />
            ))}
          </div>
          {error ? (
            <p className="field__error" role="alert">
              {error}
            </p>
          ) : (
            <p className="field__hint">{t('team.form.needsCustomers')}</p>
          )}
          {priv && (
            <p className="alert alert--info" role="status">
              {t(`team.form.private.${priv}`)}
            </p>
          )}
        </div>
      )}
      {form.role === 'technician' && (
        <div className="team-switches fade-in">
          <SwitchRow title={t('team.form.hidePhones')} hint={t('team.form.hidePhonesHint')} checked={form.hidePhones} onChange={(e) => change({ hidePhones: e.target.checked })} />
        </div>
      )}
    </>
  );
}

/** Off the calendar, but still able to sign in. Only the owner and admins see it: they can turn it off. */
export function StillSignsIn({ staffId, className = '' }) {
  const { t } = useI18n();
  const member = useTeam().members.find((m) => m.staff_id === staffId && !m.turned_off_at);
  if (!member) return null;
  return (
    <Link to={`/settings/team?person=${member.user_id}`} className={`link-btn link-btn--inline ${className}`}>
      {t('staff.stillSignsIn')}
    </Link>
  );
}

/**
 * Off the calendar, or without a login, but still paid. Easy to forget when someone leaves, and the salary would
 * keep coming off the profit every month. Only shown to people who can open payroll: nobody else loads it.
 */
export function StillPaid({ staffId, className = '' }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const paid = usePayroll().byId.get(staffId);
  if (!paid || stopOf(paid) || !can('payroll')) return null;
  return (
    <Link to={`/payroll?person=${staffId}`} className={`link-btn link-btn--inline ${className}`} onClick={(e) => e.stopPropagation()}>
      {t('staff.stillPaid')}
    </Link>
  );
}
