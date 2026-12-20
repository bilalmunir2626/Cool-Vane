import { useI18n } from '../i18n/I18nProvider.jsx';
import { PageHeader } from '../components/Ui.jsx';
import { Badge, EmptyState } from '../components/ui/index.js';

export default function Placeholder({ item }) {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t(`nav.${item.key}`)} subtitle={t(`pages.${item.key}`)} />
      <EmptyState icon={item.icon} text={t('pages.placeholder')} action={<Badge tone="sky">{t('common.comingSoon')}</Badge>} />
    </>
  );
}
