// "Reschedule": change a job's day, technician, time and length in one small panel.
// Works the same with a mouse or on a phone (where dragging is not used).
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import ScheduleFields from '../../components/ScheduleFields.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { DEFAULT_DURATION, clashesWith, parseTime, validateSchedule } from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { useStaff } from '../../lib/useStaff.js';

const fromJob = (job) => ({
  scheduledOn: job.scheduled_on || '',
  technicianId: job.technician_id || '',
  startTime: parseTime(job.start_time) ?? '',
  duration: job.duration_min || DEFAULT_DURATION,
});

/** Only the fields that really change. */
function diff(job, value) {
  const out = {};
  const current = { scheduled_on: job.scheduled_on || null, technician_id: job.technician_id || null, duration_min: job.duration_min || DEFAULT_DURATION };
  if (value.scheduled_on !== current.scheduled_on) out.scheduled_on = value.scheduled_on;
  if (value.technician_id !== current.technician_id) out.technician_id = value.technician_id;
  if (value.duration_min !== current.duration_min) out.duration_min = value.duration_min;
  const start = parseTime(job.start_time);
  const nextStart = parseTime(value.start_time);
  if (start !== nextStart) out.start_time = value.start_time;
  return out;
}

export default function ScheduleSheet({ open, job, jobs, today, onClose, onSave }) {
  const { t } = useI18n();
  const staff = useStaff();
  const formId = useId();
  const [value, setValue] = useState(() => (job ? fromJob(job) : null));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Fill in when the panel opens (not when the job refreshes in the background).
  const jobRef = useRef(job);
  jobRef.current = job;
  const jobId = job?.id;
  useLayoutEffect(() => {
    if (!open || !jobRef.current) return;
    setValue(fromJob(jobRef.current));
    setErrors({});
    setSaving(false);
  }, [open, jobId]);

  // Technicians to choose from: the active ones, plus the job's own one if taken off the calendar.
  const choices = useMemo(() => {
    const list = [...staff.active];
    const own = job?.technician_id && staff.byId.get(job.technician_id);
    if (own && !own.active) list.push(own);
    return list;
  }, [staff.active, staff.byId, job?.technician_id]);

  const clashes = useMemo(() => {
    if (!value || !job) return [];
    return clashesWith(jobs, {
      technicianId: value.technicianId || null,
      day: value.scheduledOn || null,
      start: value.startTime === '' ? null : Number(value.startTime),
      duration: Number(value.duration),
      exceptId: job.id,
    });
  }, [value, job, jobs]);

  if (!job || !value) return null;

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateSchedule(value, staff.items);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    const changes = diff(job, result.value);
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    const ok = await onSave(job, changes);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      title={t('dispatch.reschedule.title', { number: jobNumber(job.number) })}
      description={job.customer?.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving} data-autofocus>
            {t('dispatch.reschedule.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <ScheduleFields
          value={value}
          onChange={(patch) => {
            setValue((v) => ({ ...v, ...patch }));
            setErrors({});
          }}
          errors={errors}
          today={today}
          staff={choices}
          clashes={clashes}
          staffHint={staff.ready && staff.active.length === 0 ? t('dispatch.noStaffHint') : null}
        />
      </form>
    </Modal>
  );
}
