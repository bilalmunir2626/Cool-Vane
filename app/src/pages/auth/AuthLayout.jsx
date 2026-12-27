import { CalendarDays, ChartColumn, Languages } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { AUTH_IMAGE } from '../../config.js';
import { Logo } from '../../components/Logo.jsx';
import LanguageSwitch from '../../components/LanguageSwitch.jsx';

const FEATURES = [
  { key: 'f1', icon: CalendarDays },
  { key: 'f2', icon: ChartColumn },
  { key: 'f3', icon: Languages },
];

// Thin curved lines at the bottom of the picture panel.
function Waves() {
  return (
    <svg className="auth-art__waves" viewBox="0 0 600 220" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 150 C 120 110, 220 200, 360 160 S 540 90, 600 120" />
      <path d="M0 170 C 140 130, 240 215, 380 178 S 545 110, 600 140" />
      <path d="M0 190 C 150 150, 260 228, 400 195 S 550 130, 600 160" />
      <path d="M0 208 C 160 172, 280 238, 420 212 S 555 152, 600 180" />
    </svg>
  );
}

/**
 * Split screen used by sign in, sign up, password and company setup pages.
 * Picture panel on one side (hidden on phones), form on the other.
 */
export default function AuthLayout({ title, lead, children, footer, legal, about }) {
  const { t } = useI18n();
  return (
    <div className="auth">
      <aside className="auth-art">
        <div className="auth-art__photo" style={{ backgroundImage: `url(${AUTH_IMAGE})` }} />
        <div className="auth-art__shade" />
        <div className="auth-art__inner">
          <Logo light size={32} />
          <div className="auth-art__copy">
            <h2 className="auth-art__title">
              {t('art.title')} <span>{t('art.titleAccent')}</span>
            </h2>
            <p className="auth-art__lead">{t('art.lead')}</p>
            <ul className="auth-art__list">
              {FEATURES.map(({ key, icon: Icon }) => (
                <li key={key}>
                  <span className="auth-art__icon">
                    <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  {t(`art.${key}`)}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Waves />
      </aside>

      <main className="auth-side">
        <div className="auth-side__bar">
          <LanguageSwitch />
        </div>
        <div className="auth-side__body">
          <div className="auth-form">
            <Logo size={34} />
            <h1 className="auth-form__title">{title}</h1>
            {lead && <p className="auth-form__lead">{lead}</p>}
            <div className="auth-form__content">{children}</div>
            {footer && (
              <div className="auth-form__divider">
                <span>{footer}</span>
              </div>
            )}
            {legal && <p className="auth-form__legal">{legal}</p>}
            {about}
          </div>
        </div>
      </main>
    </div>
  );
}
