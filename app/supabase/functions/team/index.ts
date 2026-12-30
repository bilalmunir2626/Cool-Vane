// The Supabase Edge Function "team". It does the few things a browser must never be able to do by itself:
//   ping      can the app reach this function, and can it send emails?
//   send      emails the private link of an invitation, or of a new password
//   join      makes the login of an invited person, with the password they chose, and lets them in
//   password  saves the new password someone chose with their private link
//
// Supabase > Edge Functions: the name must be exactly  team  and "Verify JWT" is switched off, because people
// who open an invitation are not signed in yet. This function checks every caller itself.
//
// Secrets (Supabase > Edge Functions > Secrets), needed for emails only:
//   RESEND_API_KEY   the key from resend.com
//   EMAIL_FROM       CoolVane <team@coolvane.com>     (the domain must be verified in Resend)
//   APP_URL          the web address of the app, for example https://app.coolvane.com
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const BRAND = 'CoolVane';
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bytes: the most Supabase can store
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/; // the same rule as in the app

const env = (name: string) => (Deno.env.get(name) || '').trim();

/** Supabase gives a function its own keys: a list of new keys, or the older single key. */
function key(list: string, older: string) {
  try {
    const keys = JSON.parse(env(list) || '{}');
    return keys.default || Object.values(keys)[0] || env(older);
  } catch {
    return env(older);
  }
}

const url = env('SUPABASE_URL');
const publicKey = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
/** May do everything. Only used after the link, or the person who asks, was checked. */
const admin = createClient(url, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), options);

const appUrl = env('APP_URL').replace(/\/+$/, '');
const mailReady = Boolean(env('RESEND_API_KEY') && env('EMAIL_FROM') && /^https?:\/\/[^\s/]+/.test(appUrl));

/** A "no" with a code the app has words for, in both languages. */
class Refusal extends Error {}
const refuse = (code: string): never => {
  throw new Refusal(code);
};

// deno-lint-ignore no-explicit-any
type Answer = { data: any; error: { message?: string; code?: string } | null };

/** The answer of the database. It says no with a code, like invite_used. */
function answer({ data, error }: Answer) {
  if (!error) return data;
  if (error.code === '42501' || error.code === '22P02') refuse('not_allowed'); // not signed in, or not an invitation at all
  if (/^[a-z_]+$/.test(error.message || '')) refuse(error.message!);
  throw error;
}

const text = (value: unknown) => String(value ?? '').trim();

function checkPassword(value: unknown) {
  const password = String(value ?? '');
  if (password.length < MIN_PASSWORD) refuse('weak_password');
  if (new TextEncoder().encode(password).length > MAX_PASSWORD) refuse('password_long');
  return password;
}

// deno-lint-ignore no-explicit-any
type Body = Record<string, any>;

// ---------- Joining ----------
async function join(body: Body) {
  const token = text(body.token);
  const email = text(body.email).toLowerCase();
  const password = checkPassword(body.password);

  const invite = answer(await admin.rpc('invite_info', { p_token: token }));
  if (invite.state !== 'open') refuse(`invite_${invite.state}`);
  if (invite.kind !== 'invite') refuse('invite_unknown');
  if (invite.email && invite.email !== email) refuse('invite_other_email');
  if (email.length > 254 || !EMAIL.test(email)) refuse('email_address_invalid');

  // Their email needs no confirmation: the private link reached them, or they typed it at this moment.
  const make = () => admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: invite.name } });
  let made = await make();
  if (made.error?.name === 'AuthRetryableFetchError') made = await make(); // a hiccup, or two devices at the same moment
  if (made.error?.code === 'email_exists') {
    // Signed up once, but never confirmed the email and never got in: start again with a clean login.
    const unused = answer(await admin.rpc('unused_login', { p_email: email }));
    if (!unused) refuse('email_exists');
    const removed = await admin.auth.admin.deleteUser(unused);
    if (removed.error) throw removed.error;
    made = await make();
  }
  if (made.error) {
    if (['email_exists', 'weak_password', 'email_address_invalid'].includes(made.error.code || '')) refuse(made.error.code!);
    throw made.error;
  }

  const userId = made.data.user!.id;
  const joined = await admin.rpc('invite_join', { p_token: token, p_user_id: userId });
  if (joined.error) {
    // Someone else used the link a moment before, or it was taken back: no login without a team.
    await admin.auth.admin.deleteUser(userId);
    answer(joined);
  }
  return {};
}

// ---------- A new password ----------
async function savePassword(body: Body) {
  const token = text(body.token);
  const password = checkPassword(body.password);
  // The link is used up first, so it can never work twice.
  const userId = answer(await admin.rpc('password_link_take', { p_token: token }));
  const saved = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
  if (saved.error) {
    await admin.rpc('password_link_give_back', { p_token: token });
    if (saved.error.code === 'weak_password') refuse('weak_password');
    throw saved.error;
  }
  return { email: saved.data.user!.email };
}

// ---------- Emails ----------
const WORDS = {
  en: {
    roles: { admin: 'an admin', office: 'office staff', technician: 'a technician' },
    hello: 'Hello {name},',
    once: 'The link is only for you. It works once, until {date}.',
    noButton: 'If the button doesn’t open, copy this link into your browser:',
    invite: {
      subject: 'Join {company} on {app}',
      title: 'Join {company}',
      text: '{sender} added you to the {company} team as {role}. Choose a password and you are in.',
      textNobody: '{company} added you to its team as {role}. Choose a password and you are in.',
      button: 'Choose a password',
      signIn: 'After that you sign in with this email address: {email}',
      stranger: 'You don’t know {company}? Then you can ignore this email. Nothing happens until someone opens the link.',
    },
    password: {
      subject: 'Your new password for {company} on {app}',
      title: 'Choose a new password',
      text: '{sender} made this link for you, to choose a new password for {company}.',
      textNobody: 'Here is your link to choose a new password for {company}.',
      button: 'Choose a new password',
      signIn: 'You sign in with this email address: {email}',
      stranger: 'You didn’t ask for it? Then you can ignore this email. Your old password still works.',
    },
  },
  ar: {
    roles: { admin: 'مدير', office: 'موظف مكتب', technician: 'فني' },
    hello: 'مرحباً {name}،',
    once: 'الرابط لك وحدك. يعمل مرة واحدة، حتى {date}.',
    noButton: 'إذا لم يفتح الزر، فانسخ هذا الرابط إلى المتصفح:',
    invite: {
      subject: 'انضم إلى {company} على {app}',
      title: 'انضم إلى {company}',
      text: 'أضافك {sender} إلى فريق {company}، ودورك فيه: {role}. اختر كلمة مرور وستكون جاهزاً.',
      textNobody: 'أضافتك {company} إلى فريقها، ودورك فيه: {role}. اختر كلمة مرور وستكون جاهزاً.',
      button: 'اختر كلمة مرور',
      signIn: 'بعد ذلك تسجّل الدخول بهذا البريد: {email}',
      stranger: 'لا تعرف {company}؟ يمكنك تجاهل هذه الرسالة. لن يحدث شيء ما لم يُفتح الرابط.',
    },
    password: {
      subject: 'كلمة مرورك الجديدة لـ{company} على {app}',
      title: 'اختر كلمة مرور جديدة',
      text: 'أنشأ {sender} هذا الرابط لك لتختار كلمة مرور جديدة لـ{company}.',
      textNobody: 'هذا رابطك لاختيار كلمة مرور جديدة لـ{company}.',
      button: 'اختر كلمة مرور جديدة',
      signIn: 'تسجّل الدخول بهذا البريد: {email}',
      stranger: 'لم تطلب ذلك؟ يمكنك تجاهل هذه الرسالة. كلمة مرورك القديمة ما زالت تعمل.',
    },
  },
};

const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, (c) => HTML[c]);
/** "Al Noor W.L.L." in an Arabic sentence: an invisible mark keeps the last dot on its own side of the name. */
const END: Record<string, [RegExp, string]> = { ar: [/[A-Za-z][^\p{L}\p{N}\s]+$/u, '\u200E'], en: [/[\u0621-\u064A][^\p{L}\p{N}\s]+$/u, '\u200F'] };
function tidy(value: string | null, lang: 'en' | 'ar') {
  const name = (value || '').replace(/\s+/g, ' ').trim();
  const [end, mark] = END[lang];
  return end.test(name) ? name + mark : name;
}
/** Names are typed by people. An invisible character after each dot keeps an email app from making links of them. */
const plain = (name: string) => name.replace(/[./:@](?=\S)/g, '$&\u200B');
const fill = (line: string, vars: Record<string, string>) => line.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');

type Mail = { kind: 'invite' | 'password'; to: string; name: string; role: 'admin' | 'office' | 'technician'; lang: 'en' | 'ar'; token: string; company: string; sender: string | null; expires_at: string; timezone: string };

export function writeMail(mail: Mail, app: string) {
  const lang = mail.lang === 'ar' ? 'ar' : 'en';
  const all = WORDS[lang];
  const words = all[mail.kind];
  const rtl = lang === 'ar';
  const link = `${app}/join/${mail.token}`;
  // The 12-hour clock, like the app: "Friday 1 January at 11:38 PM".
  const date = new Intl.DateTimeFormat(rtl ? 'ar-KW-u-nu-latn' : 'en-GB', { timeZone: mail.timezone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' })
    .format(new Date(mail.expires_at))
    .replace(/\s([ap]m|ص|م)$/, (_, half) => `\u00a0${half.toUpperCase()}`);
  const company = tidy(mail.company, lang);
  const vars = { app: BRAND, name: plain(tidy(mail.name, lang)), company: plain(company), sender: plain(tidy(mail.sender, lang)), role: all.roles[mail.role], email: mail.to, date };
  const say = (line: string) => fill(line, vars);
  const intro = say(mail.sender ? words.text : words.textNobody);
  const subject = fill(words.subject, { ...vars, company });

  const side = rtl ? 'right' : 'left';
  const dir = rtl ? 'rtl' : 'ltr';
  const font = "font-family:'Segoe UI',Tahoma,Arial,sans-serif;";
  const p = (html: string, style = '') => `<p style="margin:0 0 16px;${style}">${html}</p>`;
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f7f9fc;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escape(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f9fc" style="background:#f7f9fc;">
<tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="540" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">
<tr><td align="${side}" dir="${dir}" style="padding:0 4px 16px;${font}font-size:20px;line-height:26px;font-weight:700;color:#0b4f9c;">${BRAND}</td></tr>
<tr><td align="${side}" dir="${dir}" bgcolor="#ffffff" style="background:#ffffff;border:1px solid #e3e8ef;border-radius:12px;padding:30px 28px 14px;${font}font-size:16px;line-height:26px;color:#1e293b;text-align:${side};word-break:break-word;">
<h1 style="margin:0 0 18px;${font}font-size:24px;line-height:32px;font-weight:700;color:#0f172a;">${escape(say(words.title))}</h1>
${p(escape(say(all.hello)))}
${p(escape(intro))}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${side}" style="margin:8px 0 24px;"><tr><td align="center" bgcolor="#0b4f9c" style="border-radius:9px;">
<a href="${escape(link)}" target="_blank" style="display:inline-block;padding:14px 28px;${font}font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:9px;">${escape(say(words.button))}</a>
</td></tr></table>
<div style="clear:both;"></div>
${p(escape(say(all.once)))}
${p(escape(say(words.signIn)))}
<p style="margin:22px 0 16px;padding-top:18px;border-top:1px solid #e3e8ef;font-size:13px;line-height:21px;color:#64748b;">${escape(all.noButton)}<br>
<a href="${escape(link)}" target="_blank" dir="ltr" style="color:#0b4f9c;word-break:break-all;">${escape(link)}</a></p>
</td></tr>
<tr><td align="${side}" dir="${dir}" style="padding:16px 4px 0;${font}font-size:13px;line-height:21px;color:#64748b;text-align:${side};">${escape(say(words.stranger))}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
  const plainText = [say(all.hello), intro, `${say(words.button)}:\n${link}`, say(all.once), say(words.signIn), say(words.stranger), BRAND].join('\n\n');
  return { subject, html, text: plainText };
}

async function send(body: Body, caller: string) {
  if (!mailReady) refuse('email_off');
  // Asked as the person who pressed "Send": the database refuses everyone who may not invite.
  const asCaller = createClient(url, publicKey, { ...options, global: { headers: { Authorization: caller } } });
  const mail = answer(await asCaller.rpc('team_email', { p_invite_id: text(body.invite_id) }));

  let sent = false;
  try {
    const { subject, html, text: plainText } = writeMail(mail, appUrl);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env('EMAIL_FROM'), to: [mail.to], subject, html, text: plainText, ...(mail.sender_email ? { reply_to: mail.sender_email } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    sent = res.ok;
    // For the developer, in Supabase > Edge Functions > team > Logs. For example: the domain is not verified.
    if (!sent) console.error('Resend said no:', res.status, await res.text());
  } catch (err) {
    console.error('Resend could not be reached:', err);
  }
  // Only an email that went out counts, and shows on the Team page.
  answer(await admin.rpc('team_email_done', { p_invite_id: text(body.invite_id), p_sent: sent }));
  if (!sent) refuse('email_refused');
  return {};
}

// ---------- The door ----------
const ACTIONS: Record<string, (body: Body, caller: string) => Promise<Body> | Body> = {
  ping: () => ({ email: mailReady }),
  send,
  join,
  password: savePassword,
};

function reply(req: Request, body: Body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': req.headers.get('Access-Control-Request-Headers') || 'authorization, apikey, content-type, x-client-info',
    },
  });
}

export async function handle(req: Request) {
  if (req.method === 'OPTIONS') return reply(req, {});
  try {
    const body = await req.json().catch(() => ({}));
    const name = String(body?.action);
    if (!Object.hasOwn(ACTIONS, name)) return reply(req, { error: 'unknown_action' }, 400);
    return reply(req, { ok: true, ...(await ACTIONS[name](body, req.headers.get('Authorization') || '')) });
  } catch (err) {
    if (err instanceof Refusal) return reply(req, { error: err.message });
    console.error(err);
    return reply(req, { error: 'function_failed' }, 500);
  }
}

Deno.serve(handle);
