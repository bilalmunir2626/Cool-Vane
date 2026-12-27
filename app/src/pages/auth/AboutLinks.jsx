import { WEBSITE_URL } from '../../config.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { ABOUT, ABOUT_PAGES } from '../../i18n/about.js';

/** Under the sign-in form: what CoolVane is, what it costs, and the policies on the website. */
export default function AboutLinks() {
  const { lang } = useI18n();
  if (!WEBSITE_URL) return null;
  const words = ABOUT[lang];
  const prefix = lang === 'ar' ? '/ar' : '';
  const link = (key, text = words[key]) => (
    <a href={`${WEBSITE_URL}${prefix}${ABOUT_PAGES[key]}`} target="_blank" rel="noreferrer">
      {text}
    </a>
  );
  return (
    <footer className="auth-about">
      <p className="auth-about__text">{words.text}</p>
      <nav aria-label={words.links}>
        <ul className="auth-about__links auth-about__links--main">
          <li>{link('pricing', words.price)}</li>
          <li>{link('website')}</li>
        </ul>
        <ul className="auth-about__links">
          {['terms', 'privacy', 'refund'].map((key) => (
            <li key={key}>{link(key)}</li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
