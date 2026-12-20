import { BRAND } from '../config.js';
import { useI18n } from '../i18n/I18nProvider.jsx';

export function LogoMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#0B4F9C" />
      <path d="M16 7v18M8.2 11.5l15.6 9M8.2 20.5l15.6-9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.6" fill="#F97316" />
    </svg>
  );
}

/** light = white text, for dark backgrounds. */
export function Logo({ size = 28, light = false }) {
  const { lang } = useI18n();
  return (
    <span className={`logo${light ? ' logo--light' : ''}`}>
      <LogoMark size={size} />
      <span className="logo__name">{lang === 'ar' ? BRAND.nameAr : BRAND.name}</span>
    </span>
  );
}
