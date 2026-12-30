// The first page of a technician: only the jobs given to them, never a price. The database sends nothing else.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, MapPin, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import ShowAll from '../../components/ShowAll.jsx';
import { Alert, PageHeader } from '../../components/Ui.jsx';
import { Button, ConfirmDialog, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatTime, jobInterval } from '../../lib/dispatch.js';
import { jobNumber } from '../../lib/jobs.js';
import { dayOf, groupMyJobs } from '../../lib/myJobs.js';
import { shortList } from '../../lib/shortList.js';
import { formatMoment } from '../../lib/time.js';
import { useMyJobs } from '../../lib/useMyJobs.js';
import { usePaged } from '../../lib/usePaged.js';
import { useToday } from '../../lib/useToday.js';
import { jobStep } from '../../lib/visitApi.js';
import { saveDraft } from '../../lib/visitDraft.js';
import { canWork, focusMyJobs, startQuestion } from '../../lib/visits.js';
import { dayLong, useDurationLabel } from '../dispatch/DispatchBits.jsx';
import { StatusBadge, dayLabel } from '../jobs/JobBits.jsx';
import FocusJob from './FocusJob.jsx';
import JobSheet, { serviceOf } from './JobSheet.jsx';

function JobCard({ job, onOpen, showDay = false, today }) {
  const { t, lang } = useI18n();
  const durationLabel = useDurationLabel();
  const iv = jobInterval(job);
  const { customer } = job;
  const place = [customer.address, customer.area].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className={`ag-job my-job status--${job.status}`} onClick={() => onOpen(job)}>
        <span className="ag-job__when num">
          {showDay && <span className="my-job__day">{dayLabel(dayOf(job), lang, today, t)}</span>}
          {iv ? (
            <>
              <bdi className="ag-job__start">{formatTime(iv.start, lang)}</bdi>
              <span className="ag-job__len">{durationLabel(iv.end - iv.start)}</span>
            </>
          ) : (
            job.status !== 'completed' && <span className="ag-job__any">{t('myJobs.anyTime')}</span>
          )}
        </span>
        <span className="ag-job__body">
          <span className="ag-job__top">
            <bdi className="ag-job__num num">{jobNumber(job.number)}</bdi>
            {job.status !== 'scheduled' && <StatusBadge status={job.status} />}
          </span>
          <span className="my-job__name">{customer.name}</span>
          {serviceOf(job, t) && <span className="my-job__service">{serviceOf(job, t)}</span>}
          {place && (
            <span className="my-job__place">
              <MapPin size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{place}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function Group({ title, count, children }) {
  return (
    <section className="my-jobs__group">
      <h2 className="my-jobs__title">
        {title}
        {count > 0 && <span className="team-count num">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function ListSkeleton() {
  return (
    <ul className="agenda__jobs" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="ag-job my-job">
          <span className="ag-job__when">
            <Skeleton width={56} height={14} />
          </span>
          <span className="ag-job__body">
            <Skeleton width={56} height={12} />
            <Skeleton width={`${70 - i * 12}%`} height={16} />
            <Skeleton width="45%" height={12} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function MyJobsPage() {
  const { t, lang } = useI18n();
  const { membership, timeZone, user } = useAuth();
  const toast = useToast();
  const { jobs, error, readAt, reload, run } = useMyJobs();
  const today = useToday(timeZone);
  const [params, setParams] = useSearchParams();
  const [detail, setDetail] = useState({ open: false, job: null, view: 'job' });
  const [ask, setAsk] = useState({ open: false, job: null, question: null });
  const [busy, setBusy] = useState(null); // { id, step } while something is being saved
  const undoToast = useRef(null); // the message with "Undo" of the last step
  const [allUpcoming, setAllUpcoming] = useState(false);
  const [retrying, setRetrying] = useState(false);

  // Before the database knows Start and Finish, the page is the plain list it was.
  const works = Boolean(jobs?.length) && canWork(jobs[0]);
  const groups = works ? focusMyJobs(jobs, today) : { now: [], next: null, ...groupMyJobs(jobs || [], today) };
  const paged = usePaged(groups.done, { list: 'my-jobs' });
  const open = (job, view = 'job') => setDetail({ open: true, job, view });
  const closeSheet = () => setDetail((s) => ({ ...s, open: false }));
  // The panel shows the newest version of the job. One that was given to someone else closes by itself.
  const current = detail.job && jobs?.find((j) => j.id === detail.job.id);

  // A tap on a notification: /?job=... The list on this phone may be older than the notification.
  const wanted = params.get('job');
  const newest = useRef(jobs);
  newest.current = jobs;
  const loaded = Boolean(jobs);
  useEffect(() => {
    if (!wanted || !loaded) return;
    setParams({}, { replace: true });
    const find = () => newest.current?.find((j) => j.id === wanted);
    if (find()) open(find());
    reload().then(() => {
      if (find()) setDetail((s) => (s.open && s.job?.id === wanted ? s : { open: true, job: find(), view: 'job' }));
      else toast.info(t('visit.gone'));
    });
  }, [wanted, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Start, undo, finish, reopen. When it can't be saved nothing is lost: what they typed stays. */
  async function step(job, name, data) {
    if (busy) return;
    setBusy({ id: job.id, step: name });
    toast.dismiss(undoToast.current); // its "Undo" was about the step before
    const undo = (back) => ({ action: { label: t('visit.undo'), onClick: () => stepRef.current(job, back) } });
    const number = jobNumber(job.number);
    try {
      await run(() => jobStep(job.id, name, data));
      if (name === 'start') undoToast.current = toast.success(t('visit.startedToast', { number }), undefined, undo('undo'));
      if (name === 'finish') {
        saveDraft(user.id, job.id, null);
        closeSheet();
        if (job.status === 'completed') toast.success(t('toast.saved'));
        else undoToast.current = toast.success(t('visit.finishedToast', { number }), undefined, undo('reopen'));
      }
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      reload();
    } finally {
      setBusy(null);
    }
  }
  const stepRef = useRef(step);
  stepRef.current = step; // "Undo" is pressed later: by then something else may be on its way
  function start(job) {
    const question = startQuestion(job, jobs, today);
    if (question) setAsk({ open: true, job, question });
    else step(job, 'start');
  }
  const onStep = (job) => (name, data) => (name === 'start' ? start(job) : step(job, name, data));
  const busyWith = (job) => (busy ? (busy.id === job.id ? busy.step : 'other') : null);

  const header = <PageHeader title={t('nav.myJobs')} subtitle={t('myJobs.subtitle')} />;

  if (!membership.staff_id) {
    return (
      <>
        {header}
        <EmptyState icon={ClipboardList} title={t('myJobs.emptyTitle')} text={t('myJobs.notLinked')} />
      </>
    );
  }
  if (!jobs) {
    return (
      <>
        {header}
        {error ? (
          <EmptyState
            icon={ClipboardList}
            title={t('myJobs.loadFailed')}
            text={t(errorKey(error))}
            action={
              <Button
                variant="secondary"
                icon={RotateCw}
                loading={retrying}
                onClick={async () => {
                  setRetrying(true);
                  await reload();
                  setRetrying(false);
                }}
              >
                {t('common.tryAgain')}
              </Button>
            }
          />
        ) : (
          <ListSkeleton />
        )}
      </>
    );
  }

  const cards = (list, props) => (
    <ul className="agenda__jobs">
      {list.map((j) => (
        <JobCard key={j.id} job={j} today={today} onOpen={open} {...props} />
      ))}
    </ul>
  );
  const top = [...groups.now, ...(groups.next ? [groups.next] : [])];
  const nothingToDo = top.length + groups.late.length + groups.today.length + groups.upcoming.length + groups.noDate.length === 0;
  const { question } = ask;

  return (
    <>
      {header}
      {error && <Alert kind="info">{t('myJobs.offline', { time: formatMoment(readAt, timeZone, lang) })}</Alert>}
      <div className="my-jobs fade-in">
        {nothingToDo && <EmptyState icon={ClipboardList} title={t('myJobs.emptyTitle')} text={t('myJobs.emptyText')} />}
        {top.length > 0 && (
          <Group title={t(groups.next ? 'visit.next' : 'visit.now')} count={top.length > 1 ? top.length : 0}>
            {top.map((j) => (
              <FocusJob key={j.id} job={j} today={today} busy={busyWith(j)} onOpen={open} onStart={start} onFinish={(job) => open(job, 'finish')} />
            ))}
          </Group>
        )}
        {groups.late.length > 0 && (
          <Group title={t('myJobs.late')} count={groups.late.length}>
            {cards(groups.late, { showDay: true })}
          </Group>
        )}
        {!nothingToDo && (groups.today.length > 0 || top.length === 0) && (
          <Group title={t(top.length > 0 ? 'visit.alsoToday' : 'myJobs.today')} count={groups.today.length}>
            {groups.today.length > 0 ? cards(groups.today) : <p className="my-jobs__none">{t('myJobs.todayNone')}</p>}
          </Group>
        )}
        {groups.upcoming.length > 0 && (
          <Group title={t('myJobs.upcoming')} count={groups.upcoming.length}>
            {cards(allUpcoming ? groups.upcoming : shortList(groups.upcoming), { showDay: true })}
            <ShowAll total={groups.upcoming.length} open={allUpcoming} onChange={setAllUpcoming} />
          </Group>
        )}
        {groups.noDate.length > 0 && (
          <Group title={t('myJobs.noDate')} count={groups.noDate.length}>
            {cards(groups.noDate)}
          </Group>
        )}
        {groups.done.length > 0 && (
          <Group title={t('myJobs.done')} count={groups.done.length}>
            <div ref={paged.topRef}>
              {cards(paged.rows, { showDay: true })}
              <Pagination paging={paged} />
            </div>
          </Group>
        )}
      </div>
      <JobSheet
        open={detail.open && Boolean(current)}
        job={current || detail.job}
        today={today}
        view={detail.view}
        busy={current && busyWith(current)}
        onView={(view) => setDetail((s) => ({ ...s, view }))}
        onClose={closeSheet}
        onStep={current && onStep(current)}
      />
      <ConfirmDialog
        open={ask.open}
        onClose={() => setAsk((s) => ({ ...s, open: false }))}
        onConfirm={() => {
          setAsk((s) => ({ ...s, open: false }));
          step(ask.job, 'start');
        }}
        title={t('visit.startAsk')}
        message={
          question &&
          (question.why === 'later'
            ? t('visit.startLater', { day: dayLong(ask.job.scheduled_on, lang) })
            : t('visit.startBusy', { number: jobNumber(question.other.number), name: question.other.customer.name }))
        }
        confirmLabel={t('visit.start')}
      />
    </>
  );
}
