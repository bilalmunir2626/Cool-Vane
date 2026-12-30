// The photos of a job: small ones next to each other, a large one after a tap, and adding new ones.
import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, ImageOff, ImagePlus, RotateCw, Trash2, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { errorKey } from '../../lib/authErrors.js';
import { thisDevice } from '../../lib/install.js';
import { patchMyJob } from '../../lib/useMyJobs.js';
import { usePhotoLinks, usePhotoQueue } from '../../lib/usePhotos.js';
import { removePhoto } from '../../lib/visitApi.js';
import { MAX_PHOTOS } from '../../lib/visits.js';
import { Button, ConfirmDialog, Modal, useToast } from '../ui/index.js';

function Photo({ url, alt, onError, large = false }) {
  const { t } = useI18n();
  if (url === null) {
    return (
      <span className="photo__gone">
        <ImageOff size={22} strokeWidth={1.7} aria-hidden="true" />
        <span>{t('visit.photoGone')}</span>
      </span>
    );
  }
  return url ? <img src={url} alt={alt} onError={onError} loading={large ? undefined : 'lazy'} decoding="async" /> : <span className="photo__wait" aria-hidden="true" />;
}

/** One photo at a time, as large as fits. onDelete(photo): only for who may remove it. */
function PhotoViewer({ photos, at, links, again, onMove, onClose, onDelete }) {
  const { t } = useI18n();
  const [ask, setAsk] = useState({ open: false, busy: false });
  const [shown, setShown] = useState(at); // stays while the box slides away
  useEffect(() => {
    if (at !== null) setShown(at);
  }, [at]);
  const index = Math.min(shown ?? 0, photos.length - 1);
  const photo = photos[index];
  const open = at !== null && Boolean(photo);

  useEffect(() => {
    if (!open || ask.open) return undefined;
    const rtl = document.documentElement.dir === 'rtl';
    const onKey = ({ key }) => {
      const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[key];
      if (step && photos[index + step]) onMove(index + step);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, ask.open, index, photos, onMove]);

  async function remove() {
    setAsk({ open: true, busy: true });
    const done = await onDelete(photo);
    setAsk({ open: false, busy: false });
    if (done && photos.length === 1) onClose();
  }
  const title = t('visit.photoOf', { n: index + 1, total: photos.length });
  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="lg"
        className="sheet--photo"
        title={title}
        footer={
          (photos.length > 1 || onDelete) && (
            <>
              {onDelete && (
                <Button variant="ghost" className="btn--danger-text photo-view__delete" icon={Trash2} onClick={() => setAsk({ open: true, busy: false })}>
                  {t('common.delete')}
                </Button>
              )}
              {photos.length > 1 && (
                <span className="photo-view__move">
                  <Button variant="secondary" disabled={index === 0} onClick={() => onMove(index - 1)} aria-label={t('visit.previousPhoto')}>
                    <ChevronLeft size={20} className="flip-rtl" aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" disabled={index === photos.length - 1} onClick={() => onMove(index + 1)} aria-label={t('visit.nextPhoto')}>
                    <ChevronRight size={20} className="flip-rtl" aria-hidden="true" />
                  </Button>
                </span>
              )}
            </>
          )
        }
      >
        <div className="photo-view">{photo && <Photo key={photo.id} large url={links[photo.path]} alt={title} onError={() => again(photo.path)} />}</div>
      </Modal>
      {onDelete && (
        <ConfirmDialog
          open={ask.open}
          onClose={() => setAsk({ open: false, busy: false })}
          onConfirm={remove}
          loading={ask.busy}
          tone="danger"
          title={t('visit.deletePhoto')}
          message={t('visit.deletePhotoText')}
          confirmLabel={t('common.delete')}
        />
      )}
    </>
  );
}

/** Small photos, and a large one after a tap. children: more squares after them. */
export function PhotoList({ photos, onDelete, children }) {
  const { t } = useI18n();
  const { links, again } = usePhotoLinks(photos);
  const [at, setAt] = useState(null);
  return (
    <>
      <ul className="photos">
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <button type="button" className="photo" onClick={() => setAt(i)} aria-label={t('visit.openPhoto', { n: i + 1 })}>
              <Photo url={links[photo.path]} alt="" onError={() => again(photo.path)} />
            </button>
          </li>
        ))}
        {children}
      </ul>
      <PhotoViewer photos={photos} at={at} links={links} again={again} onMove={setAt} onClose={() => setAt(null)} onDelete={onDelete} />
    </>
  );
}

/** The photos of a technician's own job. editable: they can still add and remove them. */
export function JobPhotos({ companyId, job, editable }) {
  const { t } = useI18n();
  const toast = useToast();
  const { items, add, retry, drop } = usePhotoQueue(companyId, job.id);
  const camera = useRef(null);
  const gallery = useRef(null);
  const room = MAX_PHOTOS - job.photos.length - items.length;

  function pick(e) {
    const files = [...e.target.files];
    e.target.value = ''; // the same photo can be chosen again
    if (files.length > room) toast.info(t('visit.photosMax', { count: MAX_PHOTOS }));
    if (files.length > 0 && room > 0) add(files.slice(0, room));
  }
  async function remove(photo) {
    try {
      await removePhoto(photo);
      patchMyJob(companyId, job.id, (j) => ({ ...j, photos: j.photos.filter((p) => p.id !== photo.id) }));
      return true;
    } catch (error) {
      toast.error(t('toast.saveFailed'), t(errorKey(error)));
      return false;
    }
  }
  // The button that was pressed goes away: the keyboard stays in the panel.
  const then = (work, key) => (e) => {
    e.currentTarget.closest('.sheet__panel')?.focus({ preventScroll: true });
    work(key);
  };
  const failed = items.find((i) => i.state === 'failed');
  const phone = thisDevice().system !== 'computer';
  if (!editable && job.photos.length === 0 && items.length === 0) return null;
  return (
    <div className="job-photos">
      {(job.photos.length > 0 || items.length > 0) && (
        <PhotoList photos={job.photos} onDelete={editable ? remove : undefined}>
          {items.map((item) => (
            <li key={item.key}>
              <span className={`photo photo--${item.state}`}>
                {item.url && <img src={item.url} alt="" />}
                {item.state === 'failed' ? (
                  <span className="photo__buttons">
                    {item.error?.code !== 'photo_unreadable' && (
                      <button type="button" onClick={then(retry, item.key)} aria-label={t('common.tryAgain')}>
                        <RotateCw size={18} strokeWidth={2} aria-hidden="true" />
                      </button>
                    )}
                    <button type="button" onClick={then(drop, item.key)} aria-label={t('common.delete')}>
                      <X size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </span>
                ) : (
                  <span className="photo__sending" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <span className="sr-only">{t('visit.sending')}</span>
                  </span>
                )}
              </span>
            </li>
          ))}
        </PhotoList>
      )}
      {failed && (
        <p className="job-photos__failed" role="alert">
          {t('visit.photoFailed')} {t(errorKey(failed.error))}
        </p>
      )}
      {items.some((i) => i.state !== 'failed') && <p className="field__hint">{t('visit.sendingText')}</p>}
      {editable && room > 0 && (
        <div className="job-photos__add">
          {/* Two buttons, because many Android phones show only the camera or only the photos behind one. */}
          {phone && (
            <Button variant="secondary" icon={Camera} onClick={() => camera.current.click()}>
              {t('visit.takePhoto')}
            </Button>
          )}
          <Button variant="secondary" icon={ImagePlus} onClick={() => gallery.current.click()}>
            {t(phone ? 'visit.fromGallery' : 'visit.addPhotos')}
          </Button>
          <input ref={camera} type="file" accept="image/*" capture="environment" onChange={pick} hidden tabIndex={-1} aria-hidden="true" />
          <input ref={gallery} type="file" accept="image/*" multiple onChange={pick} hidden tabIndex={-1} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
