import { useI18n } from '../i18n/I18nProvider.jsx';

export default function LanguageSwitch({ className = '' }) {
  const { t, lang, toggle } = useI18n();
  const target = lang === 'ar' ? 'en' : 'ar';
  return (
    <button type="button" className={`lang-switch ${className}`} onClick={toggle} lang={target} aria-label={t('lang.label')}>
      {t('lang.switchTo')}
    </button>
  );
}
