// A technician's own jobs. They stay in memory while the app is open and are read again every minute, so a job
// the office gives them shows by itself, and without internet the last list stays on screen.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { supabase } from './supabase.js';

const EVERY = 60_000;
const PAUSE = 10_000; // coming back to the app reads them again, but not twice in 10 seconds
const stores = personalMap(); // company id -> { state, listeners, loading, askedAt, version }

function storeFor(companyId) {
  if (!stores.has(companyId)) stores.set(companyId, { state: { jobs: null, error: null, readAt: null }, listeners: new Set(), loading: null, askedAt: 0, version: 0 });
  return stores.get(companyId);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

async function read(store) {
  for (;;) {
    const { version } = store;
    let answer;
    try {
      answer = await supabase.rpc('my_jobs');
    } catch (error) {
      answer = { error };
    }
    if (answer.error) return setState(store, { error: answer.error });
    if (store.version === version) return setState(store, { jobs: answer.data, error: null, readAt: new Date() });
    // They started or finished a job while this answer was on its way, so it is an old one: ask again.
  }
}
function load(store) {
  if (!store.loading) {
    store.askedAt = Date.now();
    store.loading = read(store).finally(() => {
      store.loading = null;
    });
  }
  return store.loading;
}

/** "Start job" and the like: work() answers with the new list, which is shown at once. */
async function change(store, work) {
  store.version += 1;
  const { version } = store;
  const jobs = await work();
  const alone = store.version === version;
  store.version += 1;
  setState(store, { jobs, error: null, readAt: new Date() });
  if (!alone) load(store); // something else changed meanwhile, so read everything once more
}

/** Changes one job on the screen, like a photo that was just sent. Works also when the page was left. */
export function patchMyJob(companyId, jobId, patch) {
  const store = stores.get(companyId);
  if (!store?.state.jobs) return;
  store.version += 1;
  setState(store, { jobs: store.state.jobs.map((job) => (job.id === jobId ? patch(job) : job)) });
}

/**
 * jobs: null while loading. error: the last try failed (the jobs of readAt are still there).
 * run(work): changes a job with work(), which answers with the new list.
 */
export function useMyJobs() {
  const { company } = useAuth();
  const store = storeFor(company.id);

  const state = useSyncExternalStore(
    useCallback(
      (fn) => {
        store.listeners.add(fn);
        return () => store.listeners.delete(fn);
      },
      [store],
    ),
    () => store.state,
  );

  useEffect(() => {
    load(store);
    const check = () => {
      if (document.visibilityState === 'visible' && Date.now() - store.askedAt >= PAUSE) load(store);
    };
    const timer = setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    // A notification arrived: the office changed something.
    const onMessage = ({ data }) => data?.type === 'alert' && load(store);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [store]);

  const reload = useCallback(() => load(store), [store]);
  const run = useCallback((work) => change(store, work), [store]);
  return { ...state, reload, run };
}
