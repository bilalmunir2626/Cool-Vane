// Pages for someone who can't open something: a section that is not switched on for them, their whole access
// turned off, or an app that is newer than its database.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { BRAND } from '../../config.js';
import { Alert } from '../../components/Ui.jsx';
import { Button, EmptyState } from '../../components/ui/index.js';
import AuthLayout from '../auth/AuthLayout.jsx';
import { Email } from './TeamBits.jsx';

/** A button that asks the database again whether something was switched on. */
function CheckAgain({ label, ...props }) {
  const { reloadMembership } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      icon={RotateCw}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        await reloadMembership();
        setBusy(false);
      }}
      {...props}
    >
      {label}
    </Button>
  );
}

/** Inside the app. nothing: there is no section at all this person can open. */
export function NotOpen({ nothing = false }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const vars = { company: company.name };
  return (
    <EmptyState
      icon={Lock}
      title={t(nothing ? 'access.nothingTitle' : 'access.notOpenTitle')}
      text={t(nothing ? 'access.nothingText' : 'access.notOpenText', vars)}
      action={
        nothing ? (
          <CheckAgain variant="secondary" label={t('access.checkAgain')} />
        ) : (
          <Button variant="secondary" to="/">
            {t('access.goHome')}
          </Button>
        )
      }
    />
  );
}

/** The owner or an admin turned this person's access off. */
export function TurnedOff() {
  const { t } = useI18n();
  const { user, signOut } = useAuth();
  return (
    <AuthLayout
      title={t('access.offTitle')}
      lead={t('access.offText', { app: BRAND.name })}
      footer={
        <>
          {t('access.offOwn')} <Link to="/setup">{t('access.offOwnLink')}</Link>
        </>
      }
    >
      <div className="form">
        <p className="access-who">
          {t('settings.signedInAs')} <Email address={user?.email} />
        </p>
        <CheckAgain block size="lg" label={t('access.checkAgain')} />
        <Button variant="secondary" block size="lg" onClick={signOut}>
          {t('common.signOut')}
        </Button>
      </div>
    </AuthLayout>
  );
}

/** The app files are newer than the database: the SQL file of this step was not run yet. */
export function DatabaseStep() {
  const { t } = useI18n();
  return (
    <AuthLayout title={t('access.updateTitle', { app: BRAND.name })} lead={t('access.updateText')}>
      <div className="form">
        <Alert kind="info">{t('access.updateDeveloper')}</Alert>
        <CheckAgain block size="lg" label={t('common.tryAgain')} />
      </div>
    </AuthLayout>
  );
}
