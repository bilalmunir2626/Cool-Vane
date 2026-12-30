// Settings > the app on your phone. For who said "Not now", or removed it. Not on computers, and not in the app itself.
import { useState } from 'react';
import { SquarePlus } from 'lucide-react';
import { BRAND } from '../../config.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { askBrowser, installState, isHomeScreenApp, openInstall, thisDevice } from '../../lib/install.js';
import { Button } from '../ui/index.js';

export default function PhoneSettings() {
  const { t } = useI18n();
  const [device] = useState(thisDevice);
  if (device.system === 'computer' || isHomeScreenApp()) return null;

  async function add() {
    if (!installState().offer || device.guide === 'openChrome') return openInstall();
    const answer = await askBrowser();
    return answer === 'dismissed' ? undefined : openInstall(answer === 'accepted');
  }
  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">{t('install.settings.title', { app: BRAND.name })}</h2>
      </div>
      <p className="panel__lead">{t('install.settings.text')}</p>
      <Button variant="secondary" icon={SquarePlus} onClick={add}>
        {t('install.add')}
      </Button>
    </section>
  );
}
