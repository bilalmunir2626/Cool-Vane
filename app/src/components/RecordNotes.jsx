// Working on the same records together: who added this one, and a warning when someone else changed it meanwhile.
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { formatDateTime } from '../lib/time.js';
import { useTeamNames } from '../lib/useTeamNames.js';
import { Alert } from './Ui.jsx';

/** "Added by Sara on 12 December 2026", at the end of a panel. Nothing when only one person uses the app. */
export function AddedBy({ record }) {
  const { t, lang } = useI18n();
  const { timeZone } = useAuth();
  const name = useTeamNames([record.created_by])(record.created_by);
  if (!name) return null;
  const date = formatDateTime(record.created_at, timeZone, lang, { day: 'numeric', month: 'long', year: 'numeric' });
  return <p className="added-by">{t('common.addedBy', { name, date })}</p>;
}

/** At the top of a form: someone else saved the same record while it was open. It moves itself into view. */
export function ChangedAlert({ name }) {
  const { t } = useI18n();
  const box = useRef(null);
  useEffect(() => {
    box.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);
  return (
    <div ref={box} className="changed-alert fade-in">
      <Alert kind="warn">
        <strong>{t('common.changedTitle', { name })}</strong>
        <span>{t('common.changedText')}</span>
      </Alert>
    </div>
  );
}
