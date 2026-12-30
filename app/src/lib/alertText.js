// The words of every notification, in English and Arabic. The list under the bell uses this file.
// The function "alerts" in Supabase sends the same words to the phones: everything between the two lines below is
// also in supabase/functions/alerts/index.ts, letter for letter (alertText.test.js checks it).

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

export { alertPath, alertText };
