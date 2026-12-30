// "Finish job": a note, photos and the customer's signature. None of them is a must. Also used to change them later the same day.
import { useLayoutEffect, useState } from 'react';
import { PenLine } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Field } from '../../components/Ui.jsx';
import { Button } from '../../components/ui/index.js';
import { JobPhotos } from '../../components/visit/Photos.jsx';
import { SignaturePad } from '../../components/visit/Signature.jsx';
import { MAX_NOTE, MAX_SIGNER } from '../../lib/visits.js';
import { readDraft, saveDraft } from '../../lib/visitDraft.js';

/** What the form starts with: what was typed before, or what is saved. lines: null = the signature that is there stays. */
const start = (userId, job) => readDraft(userId, job.id) ?? { note: job.visit?.note ?? '', name: job.visit?.signed_by ?? '', lines: null };

/** open: the form is on the screen. */
export function useFinishForm(job, open) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => start(user.id, job));
  useLayoutEffect(() => {
    if (open) setForm(start(user.id, job));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (patch) => {
    const next = { ...form, ...patch };
    setForm(next);
    saveDraft(user.id, job.id, next);
  };
  const data = { note: form.note, signed_by: form.name, ...(form.lines === null ? {} : { signature: form.lines }) };
  return { form, change, data };
}

export default function FinishJob({ job, form, onChange }) {
  const { t } = useI18n();
  const { company } = useAuth();
  const signed = form.lines === null && job.visit?.signed;
  return (
    <div className="lead-detail finish-job">
      <Field label={t('visit.note')} hint={t('visit.noteHint')} htmlFor="visit-note">
        <textarea id="visit-note" className="input textarea" rows={3} maxLength={MAX_NOTE} value={form.note} onChange={(e) => onChange({ note: e.target.value })} dir="auto" />
      </Field>

      <section className="lead-detail__section" aria-labelledby="visit-photos">
        <h3 className="field__label" id="visit-photos">
          {t('visit.photos')}
        </h3>
        <JobPhotos companyId={company.id} job={job} editable />
      </section>

      <section className="lead-detail__section" aria-labelledby="visit-signature">
        <h3 className="field__label" id="visit-signature">
          {t('visit.signature')}
        </h3>
        {signed ? (
          <div className="signed-note">
            <PenLine size={18} strokeWidth={1.9} aria-hidden="true" />
            <span>{job.visit.signed_by ? t('visit.signedBy', { name: job.visit.signed_by }) : t('visit.signed')}</span>
            <Button variant="secondary" size="sm" onClick={() => onChange({ lines: [] })}>
              {t('visit.signAgain')}
            </Button>
          </div>
        ) : (
          <>
            <Field label={t('visit.signerName')} htmlFor="visit-name">
              <input id="visit-name" className="input" value={form.name} maxLength={MAX_SIGNER} onChange={(e) => onChange({ name: e.target.value })} autoComplete="off" dir="auto" />
            </Field>
            <SignaturePad lines={form.lines ?? []} onChange={(lines) => onChange({ lines })} />
          </>
        )}
      </section>
      <p className="field__hint">{t('visit.optional')}</p>
    </div>
  );
}
