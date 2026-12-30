// The page behind a private link: joining the team, or choosing a new password.
// The person only chooses a password. Everything else was filled in by the one who invited them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Mail, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PasswordField, TextField } from '../../components/Fields.jsx';
import { Alert, Splash } from '../../components/Ui.jsx';
import { Button } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { supabase } from '../../lib/supabase.js';
import { MAX_PASSWORD, MIN_PASSWORD, isEmail, tidyEmail } from '../../lib/team.js';
import { acceptInvite, fetchInvite, joinWithNewLogin, saveNewPassword } from '../../lib/teamApi.js';
import AuthLayout from '../auth/AuthLayout.jsx';

// Someone else was faster, or the link was taken back while the page was open.
const LINK_ERRORS = new Set(['errors.inviteUsed', 'errors.inviteCancelled', 'errors.inviteExpired', 'errors.inviteUnknown']);

async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** Out again on this device. Where else this login is used, it stays signed in. */
const signOutHere = () => supabase.auth.signOut({ scope: 'local' });

/** Joins with a login that exists already. */
async function joinWithOldLogin(token, email, password) {
  await signIn(email, password);
  await acceptInvite(token);
}

/** "This link was used": by the same person a moment ago, when only the answer got lost? Then what they typed lets them in. */
async function isInAlready({ token, isPassword, email, password }) {
  try {
    if (isPassword) await signIn(email, password);
    else await joinWithOldLogin(token, email, password);
    return true;
  } catch {
    await signOutHere();
    return false;
  }
}

/** Who invited you, and as what. */
function Facts({ info }) {
  const { t } = useI18n();
  const facts = [
    [t('join.invitedBy'), info.invited_by],
    [t('join.role'), t(`roles.${info.role}`)],
  ].filter(([, value]) => value);
  return (
    <dl className="join-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A link that can't be used: used, taken back, too old or not complete. */
function Closed({ state, company }) {
  const { t } = useI18n();
  const { session } = useAuth();
  return (
    <AuthLayout title={t(`join.${state}Title`)} lead={t(`join.${state}Text`, { company })}>
      <div className="form">
        <Button block size="lg" to={session ? '/' : '/login'} iconEnd={ArrowRight}>
          {t(session ? 'join.backToApp' : 'auth.signIn')}
        </Button>
      </div>
    </AuthLayout>
  );
}

/** The form. onClosed() reads the link again and tells if it can't be used any more. */
function PasswordForm({ info, token, busy, onBusy, onDone, onClosed }) {
  const { t } = useI18n();
  const isPassword = info.kind === 'password';
  const [email, setEmail] = useState(info.email || '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState(null);
  // This email has a login already: the person types the password of that login instead of a new one.
  const [existing, setExisting] = useState(false);

  function askOldPassword(yes) {
    setExisting(yes);
    setPassword('');
    setErrors({});
  }

  /** Returns true when the person is in, false when the page has to ask for the password they already have. */
  async function join(address) {
    if (existing) {
      await joinWithOldLogin(token, address, password);
      return true;
    }
    try {
      await joinWithNewLogin(token, address, password);
    } catch (err) {
      if (errorKey(err) !== 'errors.userExists') throw err;
      try {
        await joinWithOldLogin(token, address, password); // they typed the password they already have
        return true;
      } catch (wrong) {
        if (errorKey(wrong) !== 'errors.invalidCredentials') throw wrong;
        return false;
      }
    }
    await signIn(address, password);
    return true;
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const address = tidyEmail(email);
    const found = {};
    if (!address) found.email = 'errors.required';
    else if (!isEmail(address)) found.email = 'errors.invalidEmail';
    if (!password) found.password = 'errors.required';
    else if (!existing && password.length < MIN_PASSWORD) found.password = 'errors.passwordShort';
    setErrors(found);
    setFailed(null);
    if (Object.keys(found).length) return;

    onBusy(true);
    try {
      if (isPassword) {
        const saved = await saveNewPassword(token, password);
        await signIn(saved.email, password);
        onDone();
        return;
      }
      if (await join(address)) {
        onDone();
        return;
      }
      askOldPassword(true);
    } catch (err) {
      const key = errorKey(err);
      if (key === 'errors.inviteUsed' && (await isInAlready({ token, isPassword, email: address, password }))) {
        onDone();
        return;
      }
      if (key === 'errors.alreadyHasCompany') {
        // They signed in with a login that works for another company: out again, this is not the right one.
        await signOutHere();
        askOldPassword(false);
        setFailed(t(info.email ? 'join.otherCompanyFixed' : 'join.otherCompany', { company: info.company, email: address }));
      } else if (['errors.weakPassword', 'errors.tooLong', 'errors.invalidCredentials'].includes(key)) setErrors({ password: key });
      else if (!LINK_ERRORS.has(key) || !(await onClosed())) setFailed(t(key));
    }
    onBusy(false);
  }

  const vars = { name: info.name, company: info.company, email: tidyEmail(email) };
  let text = { title: t('join.title', vars), lead: t('join.lead', vars), label: t('join.password'), button: t('join.button') };
  if (isPassword) text = { title: t('join.passwordTitle'), lead: t('join.passwordLead', vars), label: t('auth.newPassword'), button: t('join.passwordButton') };
  else if (existing) text = { title: t('join.existingTitle'), lead: t('join.existingLead', vars), label: t('auth.password'), button: t('join.existingButton') };

  return (
    <AuthLayout title={text.title} lead={text.lead}>
      <form className="form" onSubmit={submit} noValidate>
        {failed && <Alert>{failed}</Alert>}
        {!isPassword && <Facts info={info} />}
        <TextField
          label={t('auth.email')}
          icon={Mail}
          ltr
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck="false"
          maxLength={254}
          placeholder={t('auth.emailPlaceholder')}
          readOnly={Boolean(info.email) || existing}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((x) => ({ ...x, email: undefined }));
          }}
          error={errors.email && t(errors.email)}
          hint={existing ? undefined : t('join.emailHint')}
          extra={
            existing && !info.email ? (
              <button type="button" className="link-btn link-btn--inline field__link" onClick={() => askOldPassword(false)}>
                {t('join.otherEmail')}
              </button>
            ) : undefined
          }
        />
        <PasswordField
          key={existing ? 'existing' : 'new'}
          label={text.label}
          autoComplete={existing ? 'current-password' : 'new-password'}
          placeholder={t(existing ? 'auth.passwordPlaceholder' : 'auth.newPasswordPlaceholder')}
          maxLength={MAX_PASSWORD}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrors((x) => ({ ...x, password: undefined }));
          }}
          error={errors.password && t(errors.password)}
          hint={existing ? undefined : t('auth.passwordHint')}
          extra={
            existing ? (
              <Link className="field__link" to="/forgot-password">
                {t('auth.forgot')}
              </Link>
            ) : undefined
          }
          autoFocus={Boolean(info.email) || existing}
        />
        <Button type="submit" block size="lg" loading={busy} iconEnd={ArrowRight}>
          {text.button}
        </Button>
      </form>
    </AuthLayout>
  );
}

/** Someone is signed in on this device: often the owner who tries the link, or a person who has a login already. */
function SignedIn({ info, token, email, onDone, onClosed }) {
  const { t } = useI18n();
  const { membership, signOut } = useAuth();
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(null); // null | 'join' | 'leave'
  const works = membership && !membership.turned_off_at;
  const canJoin = info.kind === 'invite' && !works && (!info.email || info.email === tidyEmail(email));

  async function leave() {
    setBusy('leave');
    await signOut();
  }

  async function join() {
    setBusy('join');
    setFailed(null);
    try {
      await acceptInvite(token);
      onDone();
      return;
    } catch (err) {
      const key = errorKey(err);
      if (!LINK_ERRORS.has(key) || !(await onClosed())) setFailed(t(key));
    }
    setBusy(null);
  }

  if (canJoin) {
    return (
      <AuthLayout title={t('join.title', { company: info.company })} lead={t('join.asYouLead', { email })}>
        <div className="form">
          {failed && <Alert>{failed}</Alert>}
          <Facts info={info} />
          <Button block size="lg" loading={busy === 'join'} disabled={Boolean(busy)} onClick={join}>
            {t('join.button')}
          </Button>
          {!info.email && (
            <Button variant="secondary" block size="lg" loading={busy === 'leave'} disabled={Boolean(busy)} onClick={leave}>
              {t('join.asOther')}
            </Button>
          )}
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={t('join.otherTitle', { name: info.name })} lead={t('join.otherText', { email, name: info.name })}>
      <div className="form">
        {works && (
          <Button block size="lg" to="/">
            {t('join.backToApp')}
          </Button>
        )}
        <Button variant={works ? 'secondary' : 'primary'} block size="lg" loading={busy === 'leave'} onClick={leave}>
          {t('join.signOut')}
        </Button>
      </div>
    </AuthLayout>
  );
}

export default function JoinPage() {
  const { t, setLang } = useI18n();
  const { session, user, membership, reloadMembership } = useAuth();
  const navigate = useNavigate();
  const token = String(useParams().token || '').replace(/[^A-Za-z0-9]/g, ''); // a message can add a dot after a link
  const [info, setInfo] = useState(null); // null = still loading
  const [failed, setFailed] = useState(false);
  // While the form is working someone gets signed in. The page then stays as it is until they are in.
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  /** Reads what the link is for. Returns true when it can't be used (any more). */
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const latest = await fetchInvite(token);
      setInfo(latest);
      return latest.state !== 'open';
    } catch {
      setFailed(true);
      return true;
    }
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);

  // The page opens in the language of the invitation. It can still be changed at the top.
  const signedOut = session === null;
  const spoken = useRef(false);
  useEffect(() => {
    if (!info?.lang || !signedOut || spoken.current) return;
    spoken.current = true;
    setLang(info.lang);
  }, [info, signedOut, setLang]);

  // They are in: read their place in the team, then open the app.
  const userId = user?.id;
  useEffect(() => {
    if (!done || !userId) return undefined;
    let on = true;
    reloadMembership().then(() => on && navigate('/', { replace: true }));
    return () => {
      on = false;
    };
  }, [done, userId, reloadMembership, navigate]);

  if (failed) {
    return (
      <AuthLayout title={t('join.offlineTitle')} lead={t('errors.network')}>
        <div className="form">
          <Button block size="lg" icon={RotateCw} onClick={load}>
            {t('common.tryAgain')}
          </Button>
        </div>
      </AuthLayout>
    );
  }
  const waiting = !busy && (session === undefined || (session && membership === undefined));
  if (!info || done || waiting) return <Splash />;
  if (info.state !== 'open') return <Closed state={info.state} company={info.company || ''} />;

  const ownPassword = info.kind === 'password' && info.email === tidyEmail(user?.email);
  if (session && !busy && !ownPassword) return <SignedIn info={info} token={token} email={user.email} onDone={() => setDone(true)} onClosed={load} />;
  return <PasswordForm info={info} token={token} busy={busy} onBusy={setBusy} onDone={() => setDone(true)} onClosed={load} />;
}
