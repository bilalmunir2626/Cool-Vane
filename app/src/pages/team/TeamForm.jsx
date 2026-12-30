// "Add person": who it is, what they may open, and how their private link reaches them. After that the link
// is ready to send. The same form changes an invitation that is still waiting: it then gets a new link.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Mail, MessageCircle, UserPlus, UserRound } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PhoneField, SearchField, TextField } from '../../components/Fields.jsx';
import { Button, Drawer, Segmented } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { matchesPerson } from '../../lib/payroll.js';
import { nextColor, sortStaff } from '../../lib/staff.js';
import { MAX_NAME, ROLES, canManage, emptyTeamForm, freeStaff, pickStaff, sameStaff, toTeamForm, validateTeamForm } from '../../lib/team.js';
import { invitePerson } from '../../lib/teamApi.js';
import { PersonCell, showFirstError } from '../payroll/PayrollBits.jsx';
import LinkReady, { useLinkMail, whatsappMessage } from './LinkReady.jsx';
import { AccessFields } from './TeamBits.jsx';

const SEARCH_FROM = 6; // the search box appears when the list is longer than this

// What the database refused, and the box it is about.
const FIELD_OF = { member_exists: 'email', member_turned_off: 'email', invalid_email: 'email', invalid_phone: 'phone', invalid_name: 'name' };
const codeOf = (err) => Object.keys(FIELD_OF).find((code) => err.code === code || String(err.message).includes(code));

/** Someone from the staff list who has no login yet, or someone new. */
function StaffPicker({ choices, onPick, onNew, error }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const found = choices.filter((s) => matchesPerson(s, query));
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <span className="field__label">{t('team.form.fromStaff')}</span>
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
                <span className="cell-strong">{t('team.form.newPerson')}</span>
                <span className="pay-person__meta">{t('team.form.newPersonHint')}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>
    </div>
  );
}

/**
 * replaces: the invitation that is changed, or null for a new person.
 * team: { members, invites }. staff: everyone in the staff list.
 * onMade(): an invitation was made, so the lists are read again.
 */
export default function TeamForm({ open, replaces, team, staff, canEmail, onClose, onMade }) {
  const { t, lang } = useI18n();
  const { company, role: myRole, timeZone } = useAuth();
  const formId = useId();
  const alertRef = useRef(null);
  const defaults = { phoneCountry: company.country, lang };

  const [form, setForm] = useState(() => emptyTeamForm(defaults));
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState(null); // refused by the database, not about one box
  const [saving, setSaving] = useState(null); // null | 'email' | 'whatsapp'
  const [invite, setInvite] = useState(null); // made: the second step, sending the link
  const { mail, send, reset } = useLinkMail(onMade);

  const free = useMemo(() => sortStaff(freeStaff(staff, team, replaces?.staff_id)), [staff, team, replaces]);
  const choices = free.filter((s) => s.active);
  const roles = ROLES.filter((r) => canManage(myRole, r));

  useEffect(() => {
    if (!open) return;
    setForm(replaces ? toTeamForm(replaces, defaults) : { ...emptyTeamForm(defaults), isNew: choices.length === 0 });
    setErrors({});
    setFailed(null);
    setSaving(null);
    setInvite(null);
    reset();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const pick = (person) => {
    setForm((f) => pickStaff(f, person));
    setErrors({});
    setFailed(null);
  };

  const picked = form.staffId ? staff.find((s) => s.id === form.staffId) : null;
  const same = sameStaff(form, free);

  async function submit(way) {
    if (saving) return;
    const checked = validateTeamForm(form, { needs: way });
    if (checked.errors) {
      setErrors(checked.errors);
      showFirstError();
      return;
    }
    setSaving(way);
    setFailed(null);
    let made;
    try {
      // A new technician also gets a colour on the calendar.
      made = await invitePerson(company.id, { ...checked.person, color: nextColor(staff) }, replaces?.id);
    } catch (error) {
      setSaving(null);
      const code = codeOf(error);
      if (code) {
        setErrors({ [FIELD_OF[code]]: errorKey(error) });
        showFirstError();
      } else {
        setFailed(error);
        requestAnimationFrame(() => alertRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      }
      onMade(); // someone else may have changed the team or the staff list
      return;
    }
    onMade();
    if (way === 'email') await send(made);
    // The button under it opens WhatsApp too, for browsers that don't allow this after a wait.
    else window.open(whatsappMessage(made, { company, timeZone }), '_blank', 'noopener');
    setInvite(made);
    setSaving(null);
  }

  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const buttons = canEmail ? (
    <>
      <Button variant="secondary" className="btn--whatsapp" icon={MessageCircle} loading={saving === 'whatsapp'} disabled={Boolean(saving)} onClick={() => submit('whatsapp')}>
        {t('team.form.byWhatsapp')}
      </Button>
      <Button type="submit" form={formId} icon={Mail} loading={saving === 'email'} disabled={Boolean(saving)}>
        {t('team.form.byEmail')}
      </Button>
    </>
  ) : (
    <Button type="submit" form={formId} icon={MessageCircle} loading={Boolean(saving)}>
      {t('team.form.byWhatsapp')}
    </Button>
  );

  return (
    <Drawer
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={invite ? t('team.ready.title', { name: invite.name }) : t(replaces ? 'team.form.changeTitle' : 'team.form.addTitle')}
      description={invite ? undefined : replaces ? t('team.form.changeHint', { name: replaces.name }) : t('team.form.addHint')}
      footer={invite ? <Button onClick={onClose}>{t('team.ready.done')}</Button> : buttons}
    >
      {invite ? (
        <LinkReady invite={invite} mail={mail} canEmail={canEmail} onEmail={() => send(invite)} />
      ) : (
        <form
          id={formId}
          className="form job-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit(canEmail ? 'email' : 'whatsapp');
          }}
        >
          {failed && (
            <p className="alert alert--error" role="alert" ref={alertRef}>
              {t(errorKey(failed))}
            </p>
          )}
          <section className="form-section">
            <h3 className="form-section__title">{t('team.form.who')}</h3>
            {picked ? (
              <div className="picked-customer">
                <PersonCell staff={picked} />
                <button type="button" className="link-btn picked-customer__change" onClick={() => change({ staffId: '', name: '', isNew: choices.length === 0 })}>
                  {t('team.form.change')}
                </button>
              </div>
            ) : form.isNew ? (
              <>
                <TextField
                  label={t('staff.name')}
                  icon={UserRound}
                  placeholder={t('staff.namePlaceholder')}
                  maxLength={MAX_NAME}
                  autoComplete="off"
                  value={form.name}
                  onChange={(e) => change({ name: e.target.value })}
                  error={err('name')}
                  autoFocus={!replaces}
                />
                {/* The typed name is in the staff list: use that person, so nobody is in it twice. */}
                {same && (
                  <div className="team-same fade-in" role="status">
                    <p>{t('team.form.sameStaff', { name: same.name })}</p>
                    <Button variant="secondary" size="sm" className="pay-use-team" onClick={() => pick(same)}>
                      {t('team.form.useStaff', { name: same.name })}
                    </Button>
                  </div>
                )}
                {choices.length > 0 && (
                  <button type="button" className="link-btn pay-more" onClick={() => change({ isNew: false, name: '' })}>
                    {t('team.form.backToStaff')}
                  </button>
                )}
              </>
            ) : (
              <StaffPicker choices={choices} error={err('name')} onPick={pick} onNew={() => change({ isNew: true, staffId: '', name: '' })} />
            )}
          </section>

          <section className="form-section">
            <h3 className="form-section__title">{t('team.person.access')}</h3>
            <AccessFields form={form} change={change} roles={roles} error={err('sections')} />
          </section>

          <section className="form-section">
            <h3 className="form-section__title">{t('team.form.send')}</h3>
            <TextField
              label={t('team.form.email')}
              icon={Mail}
              ltr
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck="false"
              placeholder={t('auth.emailPlaceholder')}
              maxLength={254}
              value={form.email}
              onChange={(e) => change({ email: e.target.value })}
              error={err('email')}
              hint={t('team.form.emailHint')}
            />
            <PhoneField
              label={t('team.form.phone')}
              extra={optional}
              country={form.phoneCountry}
              onCountryChange={(c) => change({ phoneCountry: c, phone: form.phone })}
              value={form.phone}
              onChange={(e) => change({ phone: e.target.value })}
              error={err('phone')}
            />
            <div className="field">
              <span className="field__label">{t('team.form.language')}</span>
              <Segmented
                label={t('team.form.language')}
                value={form.lang}
                onChange={(v) => change({ lang: v })}
                options={[
                  { value: 'en', label: t('lang.en'), lang: 'en' },
                  { value: 'ar', label: t('lang.ar'), lang: 'ar' },
                ]}
              />
            </div>
            {!canEmail && (
              <p className="alert alert--info" role="status">
                {t('team.setup.noEmail')}
              </p>
            )}
          </section>
        </form>
      )}
    </Drawer>
  );
}
