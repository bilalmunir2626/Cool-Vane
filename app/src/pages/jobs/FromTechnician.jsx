// In a job's panel, for the office: when the technician started and finished, their note, photos, and the signature.
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PhotoList } from '../../components/visit/Photos.jsx';
import { SignatureView } from '../../components/visit/Signature.jsx';
import { useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatMoment } from '../../lib/time.js';
import { fetchVisit, removePhoto } from '../../lib/visitApi.js';
import { hasVisit, minutesBetween } from '../../lib/visits.js';
import { useDurationLabel } from '../dispatch/DispatchBits.jsx';

export default function FromTechnician({ open, job }) {
  const { t, lang } = useI18n();
  const { timeZone, isAdmin } = useAuth();
  const toast = useToast();
  const durationLabel = useDurationLabel();
  const [found, setFound] = useState({ jobId: null, visit: null, photos: [] });
  const { id, status, updated_at: version } = job;

  // Read when the panel opens, and again when the job changes. Without it (no internet, or a database that doesn't
  // know it yet) the panel is the same as before.
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    fetchVisit(id)
      .then((answer) => alive && setFound({ jobId: id, ...answer }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, id, status, version]);

  const { visit, photos } = found;
  if (found.jobId !== id || !hasVisit(visit, photos)) return null;

  const moment = (at) => <bdi>{formatMoment(at, timeZone, lang, { day: 'numeric', month: 'short' })}</bdi>;
  const finished = status === 'completed' ? visit?.finished_at : null; // put back to work since: not finished
  const minutes = minutesBetween(visit?.started_at, finished);
  const rows = [
    visit?.started_at && ['visit.started', moment(visit.started_at)],
    finished && ['visit.finished', moment(finished)],
    minutes > 0 && ['visit.took', durationLabel(minutes)],
  ].filter(Boolean);
  const signedBy = visit?.signed_by ? t('visit.signedBy', { name: visit.signed_by }) : t('visit.signed');

  async function remove(photo) {
    try {
      await removePhoto(photo);
      setFound((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== photo.id) }));
      return true;
    } catch (error) {
      toast.error(t('toast.saveFailed'), t(errorKey(error)));
      return false;
    }
  }
  return (
    <section className="lead-detail__section from-tech fade-in">
      <h3 className="lead-detail__label">{t('visit.fromTechnician')}</h3>
      {rows.length > 0 && (
        <dl className="ledger ledger--plain">
          {rows.map(([key, value]) => (
            <div className="ledger__row" key={key}>
              <dt>{t(key)}</dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {visit?.note && (
        <div className="lead-detail__notes">
          <p className="lead-detail__sublabel">{t('visit.officeNote')}</p>
          <p dir="auto">{visit.note}</p>
        </div>
      )}
      {photos.length > 0 && <PhotoList photos={photos} onDelete={isAdmin ? remove : undefined} />}
      {(visit?.signature || visit?.signed_by) && (
        <figure className="signed-by">
          {visit.signature && <SignatureView lines={visit.signature} label={t('visit.signature')} />}
          <figcaption>{signedBy}</figcaption>
        </figure>
      )}
    </section>
  );
}
