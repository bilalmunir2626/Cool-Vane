// The Supabase Edge Function "alerts". It sends the notifications of the app to the phones and computers where
// someone tapped "Turn on notifications", also when the app is closed.
//   key   the public key a phone needs to turn notifications on. The first time, this function makes its keys by itself.
//   run   sends what is waiting. Asked by the database after a job changed, and once a minute by its timer.
//
// Supabase > Edge Functions: the name must be exactly  alerts  and "Verify JWT" is switched off, because the
// database asks it without a login. This function checks every caller itself. It needs no secrets from you.
// @ts-nocheck: a part of this file is also in the app, which is plain JavaScript.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const BRAND = 'CoolVane';
const CONTACT = 'https://www.coolvane.com'; // Apple and Google want to know who sends
const LONGEST = 100_000; // stop after this long: the timer asks again within a minute
const AT_ONCE = 10;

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
/** May do everything. The database only lets this function use push_keys, push_take and push_done. */
const admin = createClient(url, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
// deno-lint-ignore no-explicit-any
async function database(name: string, args: Record<string, unknown> = {}): Promise<any> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw error;
  return data;
}

// ---------- Letters and bytes ----------
type Bytes = Uint8Array<ArrayBuffer>;
const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text) as Bytes;
const toBase64 = (data: Bytes) => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) as Bytes;
function join(...parts: Bytes[]) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)) as Bytes;
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

// ---------- The keys of this app ----------
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
type Setup = { public_key: string; private_key: string; run_key: string };
let setup: Setup | null = null;

async function loadSetup() {
  if (setup) return setup;
  const address = `${url}/functions/v1/alerts`;
  let kept = await database('push_keys', { p_url: address });
  if (!kept) {
    const pair = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair;
    const open = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const secret = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
    // Two of these at the same moment: the database keeps the first keys, and both get those.
    kept = await database('push_keys', { p_public_key: open, p_private_key: secret, p_url: address });
  }
  setup = kept as Setup;
  return setup;
}

/** The signature for one push server. Good for 12 hours; Apple wants the same one to be used for at least an hour. */
const signatures = new Map<string, { value: string; until: number }>();
async function signature(server: string) {
  const now = Date.now();
  const kept = signatures.get(server);
  if (kept && kept.until > now) return kept.value;
  const { public_key, private_key } = await loadSetup();
  const secret = await crypto.subtle.importKey('jwk', JSON.parse(private_key), SIGN, false, ['sign']);
  const part = (value: unknown) => toBase64(bytes(JSON.stringify(value)));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: server, exp: Math.floor(now / 1000) + 12 * 3600, sub: CONTACT })}`;
  const signed = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, secret, bytes(text)));
  const value = `vapid t=${text}.${toBase64(signed)}, k=${public_key}`;
  signatures.set(server, { value, until: now + 6 * 3600_000 });
  return value;
}

// ---------- Locking the message, so that only this phone can read it (RFC 8291 and RFC 8188) ----------
async function derive(secret: Bytes, salt: Bytes, info: Bytes, length: number) {
  const from = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, from, length * 8)) as Bytes;
}
async function lock(message: Bytes, p256dh: string, auth: string) {
  const theirs = fromBase64(p256dh);
  const mine = (await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair;
  const open = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey)) as Bytes;
  const them = await crypto.subtle.importKey('raw', theirs, CURVE, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: them }, mine.privateKey, 256)) as Bytes;
  const both = await derive(shared, fromBase64(auth), join(bytes('WebPush: info\0'), theirs, open), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16)) as Bytes;
  const secret = await derive(both, salt, bytes('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await derive(both, salt, bytes('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(message, new Uint8Array([2]) as Bytes))) as Bytes;
  return join(salt, new Uint8Array([0, 0, 16, 0, open.length]) as Bytes, open, locked);
}

// ---- the words: start ----
const WEEKDAYS = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};
const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
};
const WORDS = {
  en: {
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    job_new: 'New job: {when}',
    job_new_no_day: 'New job, no date yet',
    job_moved: 'New time: {when}',
    job_moved_no_day: 'This job has no date now',
    job_cancelled: 'Job cancelled',
    job_off: 'Job taken off your list',
    soon: 'Next job at {time}',
    job_started: '{number} started',
    job_done: '{number} is done',
    job_late: '{number} is late',
    job_late_text: 'Planned for {time}, not started yet',
    job_open: 'New job without a technician',
    my_day: 'You have {jobs} today',
    my_day_one: 'At {time}: {customer}',
    my_day_first: 'First at {time}: {customer}',
    my_day_open: 'Tap to see them.',
    day: 'Your morning summary',
    day_open: '{jobs}, {count} without a technician',
    test: 'Notifications are on',
    test_text: 'This is what they look like. Tap to open {app}.',
    jobs: { one: '{count} job', other: '{count} jobs' },
    leads: { one: '{count} follow-up due', other: '{count} follow-ups due' },
    invoices: { one: '{count} invoice overdue', other: '{count} invoices overdue' },
    parts: { one: '{count} part running low', other: '{count} parts running low' },
  },
  ar: {
    today: 'اليوم',
    tomorrow: 'غداً',
    yesterday: 'أمس',
    job_new: 'مهمة جديدة: {when}',
    job_new_no_day: 'مهمة جديدة، بدون تاريخ بعد',
    job_moved: 'موعد جديد: {when}',
    job_moved_no_day: 'لم يعد لهذه المهمة تاريخ',
    job_cancelled: 'أُلغيت المهمة',
    job_off: 'أُزيلت مهمة من قائمتك',
    soon: 'مهمتك القادمة الساعة {time}',
    job_started: 'بدأ العمل على {number}',
    job_done: 'أُنجزت المهمة {number}',
    job_late: 'تأخرت المهمة {number}',
    job_late_text: 'موعدها {time} ولم يبدأ العمل بعد',
    job_open: 'مهمة جديدة بدون فني',
    my_day: 'لديك {jobs} اليوم',
    my_day_one: 'الساعة {time}: {customer}',
    my_day_first: 'الأولى الساعة {time}: {customer}',
    my_day_open: 'اضغط لعرضها.',
    day: 'ملخص الصباح',
    day_open: '{jobs}، منها {count} بدون فني',
    test: 'الإشعارات مفعّلة',
    test_text: 'هكذا تظهر الإشعارات. اضغط لفتح {app}.',
    jobs: { zero: 'لا مهام', one: 'مهمة واحدة', two: 'مهمتان', few: '{count} مهام', many: '{count} مهمة', other: '{count} مهمة' },
    leads: { zero: 'لا متابعات', one: 'متابعة واحدة مستحقة', two: 'متابعتان مستحقتان', few: '{count} متابعات مستحقة', many: '{count} متابعة مستحقة', other: '{count} متابعة مستحقة' },
    invoices: { zero: 'لا فواتير متأخرة', one: 'فاتورة واحدة متأخرة', two: 'فاتورتان متأخرتان', few: '{count} فواتير متأخرة', many: '{count} فاتورة متأخرة', other: '{count} فاتورة متأخرة' },
    parts: { zero: 'لا قطع منخفضة', one: 'قطعة واحدة منخفضة', two: 'قطعتان منخفضتان', few: '{count} قطع منخفضة', many: '{count} قطعة منخفضة', other: '{count} قطعة منخفضة' },
  },
};
const NEAR = { '-1': 'yesterday', 0: 'today', 1: 'tomorrow' };
const dayNumber = (key) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

/** "Thu 31 Dec". With today: "Today" and "Tomorrow" too. A phone may show it a day later, so there it is always the date. */
function alertDay(key, lang, today) {
  const near = today && NEAR[dayNumber(key) - dayNumber(today)];
  if (near) return WORDS[lang][near];
  const date = new Date(`${key}T00:00:00Z`);
  return `${WEEKDAYS[lang][date.getUTCDay()]}${lang === 'ar' ? '،' : ''} ${date.getUTCDate()} ${MONTHS[lang][date.getUTCMonth()]}`;
}
/** "14:05" -> "2:05 PM" */
function alertTime(time, lang) {
  const [hours, minutes] = time.split(':').map(Number);
  const half = { en: ['AM', 'PM'], ar: ['ص', 'م'] }[lang][hours < 12 ? 0 : 1];
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')}\u00a0${half}`;
}
/** "3 jobs". The Arabic words change with the number. */
function alertCount(word, count, lang) {
  const forms = WORDS[lang][word];
  return fill(forms[new Intl.PluralRules(lang).select(count)] ?? forms.other, { count });
}
/** A name that ends with a dot, like "Al Noor W.L.L.", in a sentence in the other language: keeps the dot at its end. */
function alertName(name, lang) {
  if (lang === 'ar' && /[A-Za-z][^\p{L}\p{N}\s]+$/u.test(name)) return `${name}\u200e`;
  if (lang === 'en' && /[\u0621-\u064a][^\p{L}\p{N}\s]+$/u.test(name)) return `${name}\u200f`;
  return name;
}

/** The title and the text of a notification. today (YYYY-MM-DD): only for the list in the app. app: the name of the app. */
function alertText({ kind, data }, lang, { today = null, app = '' } = {}) {
  const words = WORDS[lang];
  const { day, time, jobs, open } = data;
  const number = data.number ? `J-${String(data.number).padStart(4, '0')}` : '';
  const line = (...pieces) => pieces.filter(Boolean).join(' · ');
  const [customer, area, who] = [data.customer, data.area, data.who].map((name) => name && alertName(name, lang));
  const clock = time && alertTime(time, lang);
  const when = day && [alertDay(day, lang, today), clock].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');
  switch (kind) {
    case 'job_new':
    case 'job_moved':
      return { title: when ? fill(words[kind], { when }) : words[`${kind}_no_day`], text: line(number, customer, area) };
    case 'job_off':
      return { title: words[data.cancelled ? 'job_cancelled' : 'job_off'], text: line(number, customer, when) };
    case 'soon':
      return { title: fill(words.soon, { time: clock }), text: line(number, customer, area) };
    case 'job_started':
    case 'job_done':
      return { title: fill(words[kind], { number }), text: line(who, customer, area) };
    case 'job_late':
      return { title: fill(words.job_late, { number }), text: line(fill(words.job_late_text, { time: clock }), who, customer) };
    case 'job_open':
      return { title: words.job_open, text: line(number, customer, when) };
    case 'my_day': {
      const count = alertCount('jobs', jobs, lang);
      const past = today && day !== today;
      const first = clock && customer && fill(words[jobs === 1 ? 'my_day_one' : 'my_day_first'], { time: clock, customer: [customer, area].filter(Boolean).join(lang === 'ar' ? '، ' : ', ') });
      return { title: past ? `${alertDay(day, lang, today)}: ${count}` : fill(words.my_day, { jobs: count }), text: first || words.my_day_open };
    }
    case 'day': {
      const all = jobs && alertCount('jobs', jobs, lang);
      const rest = ['leads', 'invoices', 'parts'].map((word) => data[word] && alertCount(word, data[word], lang));
      return { title: words.day, text: line(open ? fill(words.day_open, { jobs: all, count: open }) : all, ...rest) };
    }
    case 'test':
      return { title: words.test, text: fill(words.test_text, { app }) };
    default: // a kind from a newer version
      return { title: app, text: line(number, customer) };
  }
}

/** The page a tap opens. */
function alertPath({ kind, job_id: job }, technician) {
  if (!job || kind === 'day' || kind === 'my_day') return '/';
  return technician ? `/?job=${job}` : `/jobs?job=${job}`;
}
// ---- the words: end ----

// ---------- Sending ----------
type Item = {
  id: number; endpoint: string; p256dh: string; auth: string; lang: 'en' | 'ar'; app: string; ttl: number; unread: number;
  kind: string; job_id: string | null; data: Record<string, unknown>; role: string | null;
};
type Result = { id: number; sent?: boolean; gone?: boolean; problem?: string };

/** The message. New iPhones show it by themselves in this form; all other phones let public/sw.js of the app show it. */
function messageOf(item: Item) {
  const { title, text } = alertText(item, item.lang, { app: BRAND });
  return {
    web_push: 8030,
    notification: {
      title,
      body: text.slice(0, 400),
      navigate: `${item.app}${alertPath(item, item.role === 'technician')}`,
      lang: item.lang,
      dir: item.lang === 'ar' ? 'rtl' : 'ltr',
      tag: `${item.kind}-${item.job_id ?? ''}`,
      silent: false,
      app_badge: String(item.unread),
    },
  };
}

async function send(item: Item): Promise<Result> {
  try {
    const answer = await fetch(item.endpoint, {
      method: 'POST',
      headers: {
        authorization: await signature(new URL(item.endpoint).origin),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(item.ttl),
        urgency: 'high',
      },
      body: await lock(bytes(JSON.stringify(messageOf(item))), item.p256dh, item.auth),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    const said = (await answer.text().catch(() => '')).slice(0, 200);
    if (answer.ok) return { id: item.id, sent: true };
    // The person removed the app, or took the permission away.
    if (answer.status === 404 || answer.status === 410) return { id: item.id, gone: true };
    return { id: item.id, problem: `${answer.status} ${said}` };
  } catch (error) {
    return { id: item.id, problem: String(error) };
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Sends what is waiting. A job that changed a moment ago counts once it is quiet for 8 seconds, so we wait for that. */
async function sendAll() {
  const until = Date.now() + LONGEST;
  while (Date.now() < until) {
    const { items, wait: pause } = (await database('push_take')) as { items: Item[]; wait: number | null };
    if (items.length === 0) {
      if (pause === null) return;
      await wait(Math.min(pause, 15_000));
      continue;
    }
    for (let i = 0; i < items.length; i += AT_ONCE) {
      const results = await Promise.all(items.slice(i, i + AT_ONCE).map(send));
      for (const r of results) if (r.problem) console.error('not sent', r.id, r.problem);
      await database('push_done', { p_results: results });
    }
  }
}

// ---------- Who asks what ----------
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } });

async function handle(request: Request) {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  try {
    const { action, key: given } = await request.json().catch(() => ({}));
    if (action === 'key') return reply({ key: (await loadSetup()).public_key });
    if (action === 'run') {
      if (!given || given !== (await loadSetup()).run_key) return reply({ error: 'not_allowed' });
      const work = sendAll().catch((error) => console.error(error));
      // Answer at once, and go on sending. Supabase keeps the function awake until this is done.
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(work);
      return reply({ ok: true });
    }
    return reply({ error: 'not_allowed' });
  } catch (error) {
    console.error(error);
    return reply({ error: 'function_failed' });
  }
}

Deno.serve(handle);
