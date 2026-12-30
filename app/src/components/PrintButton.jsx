// "Print or save PDF". An older iPhone does nothing when the app on its home screen wants to print: then the way to Safari.
import { useState } from 'react';
import { Compass, Printer } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { isAppleApp, safariLink } from '../lib/install.js';
import { Button, Modal } from './ui/index.js';

/** Resolves to false when the phone did nothing. Everywhere else this waits for nothing. */
function print() {
  if (!isAppleApp()) {
    window.print();
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let started = false;
    const onStart = () => {
      started = true;
    };
    window.addEventListener('beforeprint', onStart, { once: true });
    window.print();
    setTimeout(() => {
      window.removeEventListener('beforeprint', onStart);
      resolve(started);
    }, 1_000);
  });
}

export default function PrintButton({ loading = false }) {
  const { t } = useI18n();
  const [help, setHelp] = useState(false);
  return (
    <>
      <Button icon={Printer} loading={loading} onClick={async () => setHelp(!(await print()))}>
        {t('invoices.print.print')}
      </Button>
      <Modal
        open={help}
        onClose={() => setHelp(false)}
        size="sm"
        title={t('install.print.title')}
        description={t('install.print.text')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setHelp(false)}>
              {t('common.close')}
            </Button>
            <a className="btn btn--primary btn--md" href={safariLink(window.location)} data-autofocus>
              <Compass size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('install.openSafari')}</span>
            </a>
          </>
        }
      />
    </>
  );
}
