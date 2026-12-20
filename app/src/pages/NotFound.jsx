import { useI18n } from '../i18n/I18nProvider.jsx';
import { PageHeader } from '../components/Ui.jsx';
import { Button } from '../components/ui/index.js';

export default function NotFound() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('notFound.title')} subtitle={t('notFound.text')} />
      <Button variant="secondary" to="/">
        {t('notFound.home')}
      </Button>
    </>
  );
}
