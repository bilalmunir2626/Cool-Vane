import { useI18n } from '../i18n/I18nProvider.jsx';
import AuthLayout from './auth/AuthLayout.jsx';

// Shown when the .env file is missing or empty, instead of a blank white page.
export default function ConfigMissing() {
  const { t } = useI18n();
  return (
    <AuthLayout title={t('config.title')}>
      <p className="muted">{t('config.text')}</p>
      <pre className="code" dir="ltr">{`VITE_SUPABASE_URL=https://xxxx.supabase.co\nVITE_SUPABASE_ANON_KEY=...`}</pre>
    </AuthLayout>
  );
}
