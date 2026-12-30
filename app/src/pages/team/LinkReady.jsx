// The private link of an invitation, or of a new password, and every way to send it.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, TriangleAlert } from 'lucide-react';
import { translate, useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { BRAND } from '../../config.js';
import { Button, Drawer, Segmented, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { whatsappShare } from '../../lib/invoices.js';
import { inviteLink } from '../../lib/team.js';
import { emailLink, renewLink } from '../../lib/teamApi.js';
import { formatMoment } from '../../lib/time.js';

/** The WhatsApp message with the link, in the language of the invitation. */
export function whatsappMessage(invite, { company, timeZone }) {
  const { lang } = invite;
  const text = translate(lang, `team.messages.${invite.kind}`, {
    name: invite.name,
    company: company.name,
    app: lang === 'ar' ? BRAND.nameAr : BRAND.name,
    link: inviteLink(window.location.origin, invite.token),
    date: formatMoment(invite.expires_at, timeZone, lang, { weekday: 'long', day: 'numeric', month: 'long' }),
  });
  return whatsappShare(invite.phone, text);
}

async function copyText(text, box) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page without https: copy what is selected in the box.
    box?.select();
    return document.execCommand('copy');
  }
}

/**
 * mail: { sent, error, busy } about the email of this link.
 * canEmail: false when the app can't send emails yet.
 * onLang: shows the choice of language, for a link that is sent again.
 */
export default function LinkReady({ invite, mail, canEmail, onEmail, onLang }) {
  const { t, lang } = useI18n();
  const { company, timeZone } = useAuth();
  const [copied, setCopied] = useState(false);
  const boxRef = useRef(null);
  const link = inviteLink(window.location.origin, invite.token);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const emailButton = invite.email && canEmail && (
    <Button key="mail" variant={mail.sent ? 'secondary' : 'primary'} icon={Mail} loading={mail.busy} onClick={onEmail}>
      {t(mail.sent ? 'team.ready.emailAgain' : 'team.ready.email')}
    </Button>
  );
  const whatsappButton = (
    <a key="whatsapp" className="btn btn--secondary btn--md btn--whatsapp" href={whatsappMessage(invite, { company, timeZone })} target="_blank" rel="noopener noreferrer">
      <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
      <span className="btn__label">{t('team.ready.openWhatsapp')}</span>
    </a>
  );

  return (
    <div className="link-ready fade-in">
      {mail.sent && (
        <div className="link-ready__sent" role="status">
          <span className="link-ready__icon" aria-hidden="true">
            <Check size={18} strokeWidth={2.4} />
          </span>
          <div>
            <p className="link-ready__title">{t('team.ready.emailed', { email: invite.email })}</p>
            <p className="field__hint">{t('team.ready.emailedHint')}</p>
          </div>
        </div>
      )}
      {mail.error && (
        <p className="alert alert--error" role="alert">
          {t(errorKey(mail.error))}
        </p>
      )}
      {!mail.sent && !mail.error && <p className="link-ready__lead">{t('team.ready.whatsapp')}</p>}

      {onLang && (
        <Segmented
          label={t('team.form.language')}
          value={invite.lang}
          onChange={onLang}
          options={[
            { value: 'en', label: t('lang.en'), lang: 'en' },
            { value: 'ar', label: t('lang.ar'), lang: 'ar' },
          ]}
        />
      )}

      <div className="link-ready__ways">
        {whatsappButton}
        {emailButton}
      </div>

      <div className="link-ready__copy">
        <input ref={boxRef} className="input" dir="ltr" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={t('team.ready.title', { name: invite.name })} />
        <Button variant="secondary" icon={copied ? Check : Copy} onClick={async () => setCopied(await copyText(link, boxRef.current))}>
          {t(copied ? 'team.ready.copied' : 'team.ready.copy')}
        </Button>
      </div>

      <div className="link-ready__notes">
        <TriangleAlert size={17} strokeWidth={1.9} aria-hidden="true" />
        <div>
          <p>{t(invite.kind === 'password' ? 'team.ready.onlyThemPassword' : 'team.ready.onlyThem', { name: invite.name })}</p>
          <p>
            {t('team.ready.once', {
              date: formatMoment(invite.expires_at, timeZone, lang, { weekday: 'long', day: 'numeric', month: 'long' }),
            })}
          </p>
        </div>
      </div>
    </div>
  );
}

const NO_MAIL = { sent: false, error: null, busy: false };

/** What happened with the email of a link. send(invite) resolves to true when it is on its way. */
export function useLinkMail(onSent) {
  const [mail, setMail] = useState(NO_MAIL);
  async function send(invite) {
    setMail((m) => ({ ...m, error: null, busy: true }));
    try {
      await emailLink(invite.id);
      setMail({ sent: true, error: null, busy: false });
      onSent?.();
      return true;
    } catch (error) {
      setMail((m) => ({ ...m, error, busy: false }));
      return false;
    }
  }
  return { mail, send, reset: () => setMail(NO_MAIL) };
}

/** "Send again" and "New password link": the link is there already, or was just made. */
export function LinkSheet({ open, invite, canEmail, onClose, onChanged }) {
  const { t } = useI18n();
  const toast = useToast();
  const { mail, send, reset } = useLinkMail(onChanged);
  const [current, setCurrent] = useState(invite);

  useEffect(() => {
    if (!open) return;
    setCurrent(invite);
    reset();
  }, [open, invite]); // eslint-disable-line react-hooks/exhaustive-deps

  // The new language is used for the message at once, and saved for the email and for the page behind the link.
  async function changeLang(lang) {
    const before = current;
    setCurrent({ ...current, lang });
    try {
      setCurrent(await renewLink(current.id, lang));
    } catch (err) {
      setCurrent(before);
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={current && t(current.kind === 'password' ? 'team.ready.passwordTitle' : 'team.ready.title', { name: current.name })}
      footer={<Button onClick={onClose}>{t('team.ready.done')}</Button>}
    >
      {current && <LinkReady invite={current} mail={mail} canEmail={canEmail} onEmail={() => send(current)} onLang={changeLang} />}
    </Drawer>
  );
}
