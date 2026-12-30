// Everything a report is made of, read each time Reports opens. The last numbers stay on screen until the new
// ones are here. Only people who may open Reports load them, and another user on the same computer never gets
// the previous user's copy.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { buildBooks } from './reports.js';
import { fetchReportData, isReportsMissing } from './reportsApi.js';

const REFRESH_AFTER = 60_000;
const stores = personalMap(); // "company:user:currency" -> { state, listeners, loading, loadedAt }

function storeFor(key) {
  if (!stores.has(key)) stores.set(key, { state: { books: null, error: null, missing: false, loading: false }, listeners: new Set(), loading: null, loadedAt: 0 });
  return stores.get(key);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

function load(store, companyId, currency) {
  if (!store.loading) {
    store.loadedAt = Date.now();
    setState(store, { loading: true });
    store.loading = fetchReportData(companyId)
      .then((raw) => ({ books: buildBooks(raw, currency), error: null, missing: false }))
      .catch((error) => (isReportsMissing(error) ? { error: null, missing: true } : { error }))
      .then((result) => {
        store.loading = null;
        setState(store, { ...result, loading: false });
      });
  }
  return store.loading;
}

/**
 * books: see buildBooks in reports.js, null until they are here.
 * loading: the latest are on their way. error: they could not be read, so what is on screen can be old.
 */
export function useReportData() {
  const { company, can, user } = useAuth();
  const { id: companyId, currency } = company;
  const allowed = can('reports');
  const store = storeFor(`${companyId}:${user?.id}:${currency}`);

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

  /** Reads everything again. */
  const reload = useCallback(async () => {
    if (!allowed) return;
    // One that is still on its way can have started before the last job or expense was saved.
    if (store.loading) await store.loading;
    await load(store, companyId, currency);
  }, [allowed, store, companyId, currency]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Back on this tab after a while: fetch the latest quietly.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - store.loadedAt >= REFRESH_AFTER) reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [store, reload]);

  /** The latest numbers, also when they are still on their way: a file must never have older ones than the page. */
  const latest = useCallback(async () => {
    if (store.loading) await store.loading;
    return store.state.books;
  }, [store]);

  return { ...state, allowed, reload, latest };
}
