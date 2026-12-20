// Dispatch calendar: who goes where, and when.
// Computer: Day view (technicians side by side, hour by hour) and Week view (technicians by day),
// with drag and drop, a "To schedule" list, and Undo after every move.
// Phone: a week strip and the chosen day's jobs by technician; tap a job to reschedule it.
// Every day and time is the company's own calendar and clock (see lib/dispatch.js).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, PanelRight, Plus, RotateCw, Users } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { Button, ConfirmDialog, Drawer, EmptyState, Segmented, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { useMediaQuery } from '../../lib/hooks.js';
import {
  applyChanges,
  canMove,
  clashesWith,
  findConflicts,
  isDateKey,
  jobInterval,
  lanesFor,
  moveChanges,
  nowMinutes,
  onCalendar,
  stepDate,
  trayGroups,
  undoChanges,
  visibleDays,
  weekDays,
  weekStartDay,
  weekendDays,
} from '../../lib/dispatch.js';
import { jobNumber, withStatus } from '../../lib/jobs.js';
import { deleteJob, fetchCustomers, fetchJob, fetchJobParts, updateJob } from '../../lib/jobsApi.js';
import { fetchJobsBetween, fetchJobsToSchedule, moveJob } from '../../lib/dispatchApi.js';
import { todayKey } from '../../lib/time.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useStaff } from '../../lib/useStaff.js';
import JobDetails from '../jobs/JobDetails.jsx';
import JobForm from '../jobs/JobForm.jsx';
import DayView, { PX_PER_MIN } from './DayView.jsx';
import WeekView from './WeekView.jsx';
import PhoneAgenda from './PhoneAgenda.jsx';
import JobsTray from './JobsTray.jsx';
import ScheduleSheet from './ScheduleSheet.jsx';
import StaffSheet from './StaffSheet.jsx';
import { dayLong, dayShort, techName, useTimeLabel, weekLabel } from './DispatchBits.jsx';
import { useBoardDrag } from './useBoardDrag.js';
import '../../styles/leads.css';
import '../../styles/jobs.css';
import '../../styles/dispatch.css';

const PHONE = '(max-width: 859px)';
const REFRESH_EVERY = 90_000; // quietly check for changes made by others
const VIEW_KEY = 'dispatch.view';
const TRAY_KEY = 'dispatch.tray';

const readPref = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const writePref = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode: the choice is simply not remembered
  }
};

// ---------- All jobs this page knows about, by id ----------
// Views are worked out from this one list, so a job moved anywhere shows correctly everywhere.
const initialPool = { jobs: new Map(), days: new Set(), trayReady: false };

function poolReducer(state, action) {
  switch (action.type) {
    case 'range': {
      // The database sent every job of these days: forget ones it no longer has there.
      const { from, to, rows, days } = action;
      const jobs = new Map(state.jobs);
      for (const [id, j] of jobs) if (j.scheduled_on && j.scheduled_on >= from && j.scheduled_on <= to) jobs.delete(id);
      for (const r of rows) jobs.set(r.id, r);
      const known = new Set(state.days);
      days.forEach((d) => known.add(d));
      return { ...state, jobs, days: known };
    }
    case 'tray': {
      const { today, rows } = action;
      const ids = new Set(rows.map((r) => r.id));
      const jobs = new Map(state.jobs);
      for (const [id, j] of jobs) {
        const needsSlot = (j.status === 'scheduled' || j.status === 'in_progress') && (!j.scheduled_on || j.scheduled_on < today);
        if (needsSlot && !ids.has(id)) jobs.delete(id);
      }
      for (const r of rows) jobs.set(r.id, r);
      return { ...state, jobs, trayReady: true };
    }
    case 'upsert': {
      const jobs = new Map(state.jobs);
      jobs.set(action.job.id, action.job);
      return { ...state, jobs };
    }
    case 'remove': {
      const jobs = new Map(state.jobs);
      jobs.delete(action.id);
      return { ...state, jobs };
    }
    default:
      return state;
  }
}

function BoardSkeleton({ view }) {
  const { t } = useI18n();
  const lanes = view === 'week' ? 4 : 3;
  return (
    <div className={`board-skeleton board-skeleton--${view}`} role="status" aria-live="polite">
      <span className="sr-only">{t('common.loading')}</span>
      {view === 'week' ? (
        <>
          <div className="board-skeleton__row">
            <Skeleton width="70%" height={12} />
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="board-skeleton__cell">
                <Skeleton width={34} height={11} />
                <Skeleton width={22} height={18} radius={6} />
              </span>
            ))}
          </div>
          {Array.from({ length: lanes }, (_, r) => (
            <div className="board-skeleton__row" key={r}>
              <span className="board-skeleton__lane">
                <Skeleton width={30} height={30} radius={999} />
                <Skeleton width="55%" height={12} />
              </span>
              {Array.from({ length: 7 }, (_, c) => (
                <span key={c} className="board-skeleton__cell">
                  {(r + c) % 3 === 0 && <Skeleton width="100%" height={46} radius={8} />}
                  {(r * 2 + c) % 5 === 0 && <Skeleton width="100%" height={46} radius={8} />}
                </span>
              ))}
            </div>
          ))}
        </>
      ) : (
        <div className="board-skeleton__day">
          {Array.from({ length: lanes + 1 }, (_, c) => (
            <div key={c} className="board-skeleton__col">
              <span className="board-skeleton__lane">
                <Skeleton width={30} height={30} radius={999} />
                <Skeleton width="50%" height={12} />
              </span>
              <Skeleton width="100%" height={56 + ((c * 37) % 60)} radius={8} style={{ marginTop: 40 + c * 22 }} />
              <Skeleton width="100%" height={40} radius={8} style={{ marginTop: 50 }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DispatchPage() {
  const { t, lang, dir } = useI18n();
  const { company, role, timeZone } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const options = useCompanyOptions();
  const staff = useStaff();
  const isPhone = useMediaQuery(PHONE);
  const canEdit = role === 'owner' || role === 'admin' || role === 'office';
  const canDelete = role === 'owner' || role === 'admin';
  const firstDay = weekStartDay(company.country);
  const weekend = weekendDays(company.country);

  const today = todayKey(timeZone);
  const [now, setNow] = useState(() => nowMinutes(timeZone));
  useEffect(() => {
    setNow(nowMinutes(timeZone));
    const id = setInterval(() => setNow(nowMinutes(timeZone)), 30_000);
    return () => clearInterval(id);
  }, [timeZone]);

  // Where we are: from the address (so a refresh keeps it), else today.
  const [date, setDate] = useState(() => (isDateKey(params.get('date')) ? params.get('date') : today));
  const [view, setView] = useState(() => {
    const v = params.get('view') || readPref(VIEW_KEY, 'day');
    return v === 'week' ? 'week' : 'day';
  });
  const [direction, setDirection] = useState('none');
  const [trayOpen, setTrayOpen] = useState(() => readPref(TRAY_KEY, '1') === '1');
  const [filter, setFilter] = useState('all'); // phones: one technician or everyone

  useEffect(() => {
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set('date', date);
        next.set('view', view);
        return next;
      },
      { replace: true },
    );
  }, [date, view, setParams]);

  const shownView = isPhone ? 'week' : view; // phones always load the whole week for the strip
  const days = useMemo(() => (isPhone ? weekDays(date, firstDay) : visibleDays(view, date, firstDay)), [isPhone, view, date, firstDay]);
  const from = days[0];
  const to = days[days.length - 1];

  // ---------- Data ----------
  const [pool, dispatch] = useReducer(poolReducer, initialPool);
  const poolRef = useRef(pool);
  poolRef.current = pool;
  const mutations = useRef(0); // goes up on every change made here, so an older answer never overwrites it
  const [loadError, setLoadError] = useState(null);
  const loadedAt = useRef(0);
  const { ensure: ensureOptions } = options;
  const { ensure: ensureStaff, reload: reloadStaff } = staff;

  const loadRange = useCallback(
    async (a, b, list, { quiet = false, retry = true } = {}) => {
      const seq = mutations.current;
      try {
        const rows = await fetchJobsBetween(company.id, a, b);
        if (seq !== mutations.current) {
          if (retry) return loadRange(a, b, list, { quiet: true, retry: false });
          return;
        }
        dispatch({ type: 'range', from: a, to: b, rows, days: list });
        loadedAt.current = Date.now();
        setLoadError(null);
      } catch (err) {
        if (!quiet) setLoadError(errorKey(err));
      }
    },
    [company.id],
  );

  const loadTray = useCallback(
    async ({ retry = true } = {}) => {
      const seq = mutations.current;
      const day = todayKey(timeZone);
      try {
        const rows = await fetchJobsToSchedule(company.id, day);
        if (seq !== mutations.current) {
          if (retry) return loadTray({ retry: false });
          return;
        }
        dispatch({ type: 'tray', today: day, rows });
      } catch {
        // The board still works; the list fills in on the next refresh.
      }
    },
    [company.id, timeZone],
  );

  const rangeKey = `${from}|${to}`;
  useEffect(() => {
    const known = days.every((d) => poolRef.current.days.has(d));
    setLoadError(null);
    loadRange(from, to, days, { quiet: known });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, loadRange]);

  useEffect(() => {
    loadTray();
    ensureOptions().catch(() => {});
    ensureStaff().catch(() => {});
  }, [loadTray, ensureOptions, ensureStaff]);

  // Others may be moving jobs too: check quietly every 90 seconds and when coming back to the tab.
  const refresh = useCallback(() => {
    loadRange(from, to, days, { quiet: true });
    loadTray();
    reloadStaff();
  }, [from, to, days, loadRange, loadTray, reloadStaff]);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > REFRESH_EVERY - 1000) refresh();
    };
    const id = setInterval(tick, REFRESH_EVERY);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > 30_000) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  // Customers are only needed for "New job": loaded in the background.
  const [customers, setCustomers] = useState(null);
  const customersLoad = useRef(null);
  const ensureCustomers = useCallback(() => {
    if (!customersLoad.current) {
      customersLoad.current = fetchCustomers(company.id)
        .then((list) => {
          setCustomers(list);
          return list;
        })
        .catch((err) => {
          customersLoad.current = null;
          throw err;
        });
    }
    return customersLoad.current;
  }, [company.id]);
  useEffect(() => {
    if (!canEdit) return undefined;
    const id = setTimeout(() => ensureCustomers().catch(() => {}), 600);
    return () => clearTimeout(id);
  }, [canEdit, ensureCustomers]);

  // ---------- What is on screen ----------
  const allJobs = useMemo(() => [...pool.jobs.values()], [pool.jobs]);
  const rangeJobs = useMemo(() => allJobs.filter((j) => onCalendar(j) && j.scheduled_on >= from && j.scheduled_on <= to), [allJobs, from, to]);
  const dayJobs = useMemo(() => (shownView === 'day' ? rangeJobs.filter((j) => j.scheduled_on === date) : rangeJobs), [rangeJobs, shownView, date]);
  const lanes = useMemo(() => lanesFor(staff.items, rangeJobs), [staff.items, rangeJobs]);
  const clashes = useMemo(() => findConflicts(rangeJobs), [rangeJobs]);
  const tray = useMemo(() => trayGroups(allJobs, today), [allJobs, today]);
  const trayCount = tray.unscheduled.length + tray.overdue.length;
  const known = days.every((d) => pool.days.has(d));
  const boardReady = known && staff.ready;

  // ---------- Panels ----------
  const [detail, setDetail] = useState({ open: false, id: null });
  const [form, setForm] = useState({ open: false, job: null, parts: null, preset: null });
  const [schedule, setSchedule] = useState({ open: false, id: null });
  const [staffOpen, setStaffOpen] = useState(false);
  const [phoneTray, setPhoneTray] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState({ open: false, job: null, busy: false });
  const [freshId, setFreshId] = useState(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!freshId) return undefined;
    const id = setTimeout(() => setFreshId(null), 2600);
    return () => clearTimeout(id);
  }, [freshId]);

  const detailJob = detail.id ? pool.jobs.get(detail.id) || null : null;
  const scheduleJob = schedule.id ? pool.jobs.get(schedule.id) || null : null;

  // ---------- Moving jobs ----------
  const pending = useRef(new Map()); // job id -> moves still being saved
  const chains = useRef(new Map()); // job id -> the last save, so moves of one job save in order
  const versions = useRef(new Map()); // job id -> updated_at of the last saved version
  const timeLabel = useTimeLabel();

  const describe = useCallback(
    (job) => {
      const s = job.technician_id ? staff.byId.get(job.technician_id) : null;
      if (!job.scheduled_on) return [techName(s, t), t('jobs.noDate')].join(' · ');
      return [techName(s, t), dayShort(job.scheduled_on, lang), timeLabel(job)].join(' · ');
    },
    [staff.byId, t, lang, timeLabel],
  );

  const move = useCallback(
    (jobArg, changes, { undo = false, quietToast = false } = {}) => {
      const id = jobArg.id;
      const before = poolRef.current.jobs.get(id) || jobArg;
      const optimistic = applyChanges(before, changes);
      mutations.current += 1;
      dispatch({ type: 'upsert', job: optimistic });
      pending.current.set(id, (pending.current.get(id) || 0) + 1);

      const previous = chains.current.get(id) || Promise.resolve();
      const run = previous.then(async () => {
        const base = { ...before, updated_at: versions.current.get(id) || before.updated_at };
        try {
          const saved = await moveJob(base, changes);
          versions.current.set(id, saved.updated_at);
          mutations.current += 1;
          // If another move of this job is still waiting, keep showing that one.
          if ((pending.current.get(id) || 0) <= 1) dispatch({ type: 'upsert', job: saved });
          if (undo) {
            toast.success(t('dispatch.undone', { number: jobNumber(saved.number) }));
          } else if (!quietToast) {
            const clash = clashesWith([...poolRef.current.jobs.values()], {
              technicianId: saved.technician_id,
              day: saved.scheduled_on,
              start: jobInterval(saved)?.start ?? null,
              duration: saved.duration_min,
              exceptId: saved.id,
            })[0];
            const message = clash ? `${describe(saved)}. ${t('dispatch.clashWith', { number: jobNumber(clash.number) })}` : describe(saved);
            const title = 'duration_min' in changes && Object.keys(changes).length === 1 ? t('dispatch.resized', { number: jobNumber(saved.number) }) : t('dispatch.moved', { number: jobNumber(saved.number) });
            toast[clash ? 'info' : 'success'](title, message, {
              action: { label: t('dispatch.undo'), onClick: () => move(saved, undoChanges(before, changes), { undo: true }) },
            });
          }
          return true;
        } catch (err) {
          mutations.current += 1;
          if (err?.code === 'job_changed' && err.fresh) {
            versions.current.set(id, err.fresh.updated_at);
            dispatch({ type: 'upsert', job: err.fresh });
            toast.error(t('dispatch.changedByOther', { number: jobNumber(before.number) }), t('dispatch.changedByOtherText'));
          } else if (err?.code === 'job_not_found') {
            dispatch({ type: 'remove', id });
            toast.error(t('toast.saveFailed'), t('errors.jobNotFound'));
          } else {
            dispatch({ type: 'upsert', job: before });
            toast.error(t('toast.saveFailed'), t(errorKey(err)));
          }
          return false;
        } finally {
          const left = (pending.current.get(id) || 1) - 1;
          if (left) pending.current.set(id, left);
          else pending.current.delete(id);
        }
      });
      chains.current.set(
        id,
        run.catch(() => false),
      );
      return run;
    },
    [toast, t, describe],
  );

  const onDrop = useCallback(
    (job, target) => {
      const current = poolRef.current.jobs.get(job.id) || job;
      if (!canMove(current)) return;
      const changes = moveChanges(current, target);
      if (changes) move(current, changes);
    },
    [move],
  );
  const { drag, startDrag, ghostRef, registerScroller } = useBoardDrag({ onDrop, pxPerMin: PX_PER_MIN, enabled: canEdit && !isPhone });

  const onResize = useCallback(
    (job, duration) => {
      const current = poolRef.current.jobs.get(job.id) || job;
      const changes = moveChanges(current, { duration });
      if (changes) move(current, changes);
    },
    [move],
  );

  // ---------- Other actions ----------
  const openJob = useCallback((job) => {
    setDetail({ open: true, id: job.id });
    // It may have changed on another screen.
    fetchJob(job.id)
      .then((fresh) => {
        if ((pending.current.get(job.id) || 0) > 0) return;
        versions.current.set(fresh.id, fresh.updated_at);
        dispatch({ type: 'upsert', job: fresh });
      })
      .catch(() => {});
  }, []);

  const openCreate = useCallback(
    async (slot = {}) => {
      if (!canEdit) return;
      setOpening(true);
      try {
        await ensureCustomers();
        setForm({ open: true, job: null, parts: null, preset: { schedule: { scheduledOn: date, ...slot } } });
      } catch (err) {
        toast.error(t('jobs.loadFailed'), t(errorKey(err)));
      } finally {
        setOpening(false);
      }
    },
    [canEdit, ensureCustomers, date, toast, t],
  );

  async function openEdit(job) {
    setDetail((d) => ({ ...d, open: false }));
    try {
      const [parts] = await Promise.all([fetchJobParts(job.id), ensureCustomers()]);
      setForm({ open: true, job, parts, preset: null });
    } catch (err) {
      toast.error(t('jobs.loadFailed'), t(errorKey(err)));
    }
  }

  function onSaved(row, isNew) {
    setForm((f) => ({ ...f, open: false }));
    mutations.current += 1;
    versions.current.set(row.id, row.updated_at);
    dispatch({ type: 'upsert', job: row });
    if (row.customer && customers && !customers.some((c) => c.id === row.customer.id)) setCustomers((list) => [...list, row.customer]);
    setFreshId(row.id);
    if (isNew && row.scheduled_on && (row.scheduled_on < from || row.scheduled_on > to)) {
      setDirection(row.scheduled_on > to ? 'next' : 'prev');
      setDate(row.scheduled_on);
    }
  }

  async function changeStatus(job, status) {
    if (job.status === status) return;
    mutations.current += 1;
    dispatch({ type: 'upsert', job: withStatus(job, status, today) });
    try {
      const saved = await updateJob(job.id, { status, done_on: null });
      mutations.current += 1;
      versions.current.set(saved.id, saved.updated_at);
      dispatch({ type: 'upsert', job: saved });
      toast.success(t('jobs.statusChanged', { number: jobNumber(job.number), status: t(`jobStatuses.${status}`) }));
    } catch (err) {
      dispatch({ type: 'upsert', job });
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  async function confirmDelete() {
    const job = deleteAsk.job;
    setDeleteAsk((s) => ({ ...s, busy: true }));
    try {
      await deleteJob(job.id);
      mutations.current += 1;
      dispatch({ type: 'remove', id: job.id });
      setDeleteAsk({ open: false, job, busy: false });
      setDetail((d) => ({ ...d, open: false }));
      toast.success(t('jobs.deleted'));
    } catch (err) {
      setDeleteAsk((s) => ({ ...s, busy: false }));
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
    }
  }

  // ---------- Moving around the calendar ----------
  const go = useCallback(
    (step) => {
      setDirection(step > 0 ? 'next' : 'prev');
      setDate((d) => stepDate(isPhone ? 'week' : view, d, step));
    },
    [isPhone, view],
  );
  const goToday = useCallback(() => {
    setDirection(today > date ? 'next' : today < date ? 'prev' : 'none');
    setDate(today);
  }, [today, date]);
  const changeView = useCallback((v) => {
    setDirection('none');
    setView(v);
    writePref(VIEW_KEY, v);
  }, []);
  const openDay = useCallback((d) => {
    setDirection('none');
    setDate(d);
    setView('day');
    writePref(VIEW_KEY, 'day');
  }, []);
  const selectDay = useCallback(
    (d) => {
      setDirection(d > date ? 'next' : d < date ? 'prev' : 'none');
      setDate(d);
    },
    [date],
  );
  const toggleTray = () => {
    setTrayOpen((o) => {
      writePref(TRAY_KEY, o ? '0' : '1');
      return !o;
    });
  };

  const anyPanelOpen = detail.open || form.open || schedule.open || staffOpen || phoneTray || deleteAsk.open;
  // Keyboard: ← → move, T today, D day, W week, N new job.
  useEffect(() => {
    if (isPhone) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen || drag) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      const k = e.key.toLowerCase();
      const rtl = dir === 'rtl';
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        // Arrows follow the screen: in Arabic the next day is on the left.
        go((e.key === 'ArrowRight') !== rtl ? 1 : -1);
      } else if (k === 't') goToday();
      else if (k === 'd') changeView('day');
      else if (k === 'w') changeView('week');
      else if (k === 'n' && canEdit) openCreate();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPhone, anyPanelOpen, drag, dir, go, goToday, changeView, canEdit, openCreate]);

  // ---------- Screen ----------
  const title = isPhone
    ? weekLabel(days, lang)
    : view === 'day'
      ? dayLong(date, lang)
      : weekLabel(days, lang);
  const showStaffBanner = canEdit && staff.ready && staff.active.length === 0;

  let board;
  if (loadError && !known) {
    board = (
      <EmptyState
        icon={CalendarDays}
        title={t('dispatch.loadFailed')}
        text={t(loadError)}
        action={
          <Button variant="secondary" icon={RotateCw} onClick={() => loadRange(from, to, days)}>
            {t('common.tryAgain')}
          </Button>
        }
      />
    );
  } else if (!boardReady) {
    board = isPhone ? (
      <div className="agenda" aria-hidden="true">
        <div className="board-skeleton__strip">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} width="100%" height={56} radius={14} />
          ))}
        </div>
        <Skeleton width="45%" height={18} style={{ margin: '18px 0 12px' }} />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} width="100%" height={76} radius={14} style={{ marginBottom: 10 }} />
        ))}
      </div>
    ) : (
      <BoardSkeleton view={view} />
    );
  } else if (isPhone) {
    board = (
      <PhoneAgenda
        days={days}
        date={date}
        today={today}
        weekend={weekend}
        lanes={lanes}
        jobs={rangeJobs}
        clashes={clashes}
        filter={lanes.some((l) => l.id === filter) ? filter : 'all'}
        onFilter={setFilter}
        freshId={freshId}
        canEdit={canEdit}
        direction={direction}
        onSelectDate={selectDay}
        onStep={go}
        onOpen={openJob}
        onCreate={openCreate}
        trayCount={trayCount}
        onOpenTray={() => setPhoneTray(true)}
      />
    );
  } else if (view === 'week') {
    board = (
      <WeekView
        days={days}
        today={today}
        weekend={weekend}
        lanes={lanes}
        jobs={rangeJobs}
        clashes={clashes}
        canEdit={canEdit}
        drag={drag}
        freshId={freshId}
        onOpen={openJob}
        onOpenDay={openDay}
        onStartDrag={startDrag}
        onCreate={openCreate}
        registerScroller={registerScroller}
      />
    );
  } else {
    board = (
      <DayView
        day={date}
        today={today}
        lanes={lanes}
        jobs={dayJobs}
        clashes={clashes}
        now={now}
        canEdit={canEdit}
        drag={drag}
        freshId={freshId}
        onOpen={openJob}
        onStartDrag={startDrag}
        onResize={onResize}
        onCreate={openCreate}
        registerScroller={registerScroller}
      />
    );
  }

  const ghostTech = drag?.job.technician_id ? staff.byId.get(drag.job.technician_id) : null;

  return (
    <div className={`dispatch${isPhone ? ' dispatch--phone' : ''}`}>
      <div className="leads-head">
        <PageHeader title={t('nav.dispatch')} subtitle={isPhone ? null : t('dispatch.subtitle')}>
          <Button variant="secondary" icon={Users} onClick={() => setStaffOpen(true)}>
            {t('dispatch.technicians')}
          </Button>
          {canEdit && !isPhone && (
            <Button variant="cta" icon={Plus} onClick={() => openCreate()} loading={opening} title={t('dispatch.shortcuts')} aria-keyshortcuts="n">
              {t('jobs.add')}
            </Button>
          )}
        </PageHeader>
      </div>
      {canEdit &&
        isPhone &&
        createPortal(
          <button type="button" className="fab fab--dispatch" onClick={() => openCreate()} aria-label={t('jobs.add')}>
            <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>,
          document.body,
        )}

      {showStaffBanner && (
        <div className="dispatch-banner fade-in">
          <span className="dispatch-banner__icon" aria-hidden="true">
            <Users size={20} strokeWidth={1.8} />
          </span>
          <span className="dispatch-banner__text">
            <span className="cell-strong">{t('dispatch.noStaffTitle')}</span>
            <span className="muted">{t('dispatch.noStaffText')}</span>
          </span>
          <Button size="sm" icon={Plus} onClick={() => setStaffOpen(true)}>
            {t('staff.add')}
          </Button>
        </div>
      )}

      <div className="dispatch-bar">
        <div className="dispatch-bar__nav">
          <Button variant="secondary" size="sm" onClick={goToday} disabled={days.includes(today) && (isPhone || view === 'week' || date === today)} title={isPhone ? undefined : 'T'}>
            {t('jobs.day.today')}
          </Button>
          {!isPhone && (
            <span className="dispatch-bar__arrows">
              <button type="button" className="icon-btn" onClick={() => go(-1)} aria-label={t(view === 'week' ? 'dispatch.prevWeek' : 'dispatch.prevDay')}>
                <ChevronLeft size={20} className="flip-rtl" aria-hidden="true" />
              </button>
              <button type="button" className="icon-btn" onClick={() => go(1)} aria-label={t(view === 'week' ? 'dispatch.nextWeek' : 'dispatch.nextDay')}>
                <ChevronRight size={20} className="flip-rtl" aria-hidden="true" />
              </button>
            </span>
          )}
          <h2 className="dispatch-bar__title" aria-live="polite">
            {title}
          </h2>
        </div>
        {isPhone && (
          <button type="button" className="icon-btn dispatch-bar__tech" onClick={() => setStaffOpen(true)} aria-label={t('dispatch.technicians')}>
            <Users size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
        {!isPhone && (
          <div className="dispatch-bar__end">
            <Segmented
              size="sm"
              label={t('dispatch.view.label')}
              value={view}
              onChange={changeView}
              options={[
                { value: 'day', label: t('dispatch.view.day') },
                { value: 'week', label: t('dispatch.view.week') },
              ]}
            />
            <button type="button" className={`tray-toggle${trayOpen ? ' is-on' : ''}`} onClick={toggleTray} aria-pressed={trayOpen}>
              <PanelRight size={17} strokeWidth={1.9} className="flip-rtl" aria-hidden="true" />
              <span>{t('dispatch.tray.title')}</span>
              {trayCount > 0 && <span className={`tray-toggle__count num${tray.overdue.length ? ' is-late' : ''}`}>{trayCount}</span>}
            </button>
          </div>
        )}
      </div>

      <div className={`dispatch-body${!isPhone && trayOpen ? ' has-tray' : ''}`}>
        <div className={`dispatch-board dispatch-anim--${direction}`} key={isPhone ? 'phone' : `${view}|${rangeKey}|${boardReady}`}>
          {board}
        </div>
        {!isPhone && trayOpen && (
          <JobsTray groups={tray} today={today} canEdit={canEdit} drag={drag} onOpen={openJob} onStartDrag={startDrag} />
        )}
      </div>

      {drag &&
        createPortal(
          <div ref={ghostRef} className={`drag-ghost${drag.target?.type === 'time' ? ' is-hidden' : ''}${drag.target ? '' : ' is-nowhere'}${ghostTech ? ` tech--${ghostTech.color}` : ''}`} aria-hidden="true">
            <span className="drag-ghost__num num">{jobNumber(drag.job.number)}</span>
            <span className="drag-ghost__name">{drag.job.customer?.name}</span>
            {drag.target?.type === 'tray' && <span className="drag-ghost__hint">{t('dispatch.tray.dropHint')}</span>}
          </div>,
          document.body,
        )}

      <Drawer open={phoneTray} onClose={() => setPhoneTray(false)} title={t('dispatch.tray.title')} description={t('dispatch.tray.phoneHint')}>
        <JobsTray
          phone
          groups={tray}
          today={today}
          canEdit={canEdit}
          drag={null}
          onOpen={(job) => {
            setPhoneTray(false);
            if (canEdit && canMove(job)) setSchedule({ open: true, id: job.id });
            else openJob(job);
          }}
          onStartDrag={() => {}}
        />
      </Drawer>

      <JobDetails
        open={detail.open && Boolean(detailJob)}
        job={detailJob}
        today={today}
        canEdit={canEdit}
        canDelete={canDelete}
        showMoney={canEdit}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onStatus={changeStatus}
        onEdit={openEdit}
        onDelete={(job) => setDeleteAsk({ open: true, job, busy: false })}
        onOpenCustomer={(id) => navigate(`/customers?customer=${id}`)}
        onReschedule={(job) => {
          setDetail((d) => ({ ...d, open: false }));
          setSchedule({ open: true, id: job.id });
        }}
      />

      {canEdit && (
        <ScheduleSheet
          open={schedule.open && Boolean(scheduleJob)}
          job={scheduleJob}
          jobs={allJobs}
          today={today}
          onClose={() => setSchedule((s) => ({ ...s, open: false }))}
          onSave={async (job, changes) => {
            const ok = await move(job, changes);
            if (ok && changes.scheduled_on && (changes.scheduled_on < from || changes.scheduled_on > to)) {
              setDirection(changes.scheduled_on > to ? 'next' : 'prev');
              setDate(changes.scheduled_on);
            }
            if (ok) setFreshId(job.id);
            return ok;
          }}
        />
      )}

      {canEdit && (
        <JobForm
          open={form.open}
          job={form.job}
          parts={form.parts}
          preset={form.preset}
          customers={customers || []}
          otherJobs={allJobs}
          today={today}
          onClose={() => setForm((f) => ({ ...f, open: false }))}
          onSaved={onSaved}
        />
      )}

      <StaffSheet open={staffOpen} onClose={() => setStaffOpen(false)} canManage={canEdit} />

      <ConfirmDialog
        open={deleteAsk.open}
        onClose={() => setDeleteAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmDelete}
        loading={deleteAsk.busy}
        tone="danger"
        title={t('jobs.delete.title', { number: deleteAsk.job ? jobNumber(deleteAsk.job.number) : '' })}
        message={t('jobs.delete.text')}
        confirmLabel={t('common.delete')}
      />
    </div>
  );
}

