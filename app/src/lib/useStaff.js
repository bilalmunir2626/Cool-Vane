// The company's team, loaded once and shared by every screen (calendar, job form, job details, payroll).
// Adding or renaming someone shows straight away everywhere.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { createStaff, fetchStaff, updateStaff } from './dispatchApi.js';
import { personalMap } from './memory.js';
import { isTechnician, takesJobs } from './staff.js';

const stores = personalMap(); // company id -> { state, listeners, loading }

function storeFor(companyId) {
  if (!stores.has(companyId)) stores.set(companyId, { state: { items: null, error: null }, listeners: new Set(), loading: null });
  return stores.get(companyId);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

function load(store, companyId) {
  if (!store.loading) {
    store.loading = fetchStaff(companyId)
      .then((items) => setState(store, { items, error: null }))
      .catch((error) => setState(store, { error }))
      .finally(() => {
        store.loading = null;
      });
  }
  return store.loading;
}

const upsert = (list, row) => (list.some((s) => s.id === row.id) ? list.map((s) => (s.id === row.id ? row : s)) : [...list, row]);

/**
 * items: the whole team. technicians: without the office staff who are only on payroll.
 * active: the technicians on the calendar now, in calendar order. byId finds anyone.
 */
export function useStaff() {
  const { company } = useAuth();
  const companyId = company.id;
  const store = storeFor(companyId);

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
    if (store.state.items === null) load(store, companyId);
  }, [store, companyId]);

  const items = useMemo(() => state.items || [], [state.items]);
  const byId = useMemo(() => new Map(items.map((s) => [s.id, s])), [items]);
  const technicians = useMemo(() => items.filter(isTechnician), [items]);
  const active = useMemo(() => items.filter(takesJobs).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)), [items]);

  const add = useCallback(
    async (row) => {
      const saved = await createStaff(companyId, row);
      setState(store, { items: upsert(store.state.items || [], saved) });
      return saved;
    },
    [store, companyId],
  );

  const update = useCallback(
    async (id, changes) => {
      const saved = await updateStaff(id, changes);
      setState(store, { items: upsert(store.state.items || [], saved) });
      return saved;
    },
    [store],
  );

  // Quietly fetch again. A read that is already on its way may be from before a change: wait for it, then read once more.
  const reload = useCallback(async () => {
    if (store.loading) await store.loading;
    await load(store, companyId);
  }, [store, companyId]);

  /** Resolves once the list is loaded (fails if it cannot be loaded). */
  const ensure = useCallback(async () => {
    if (store.state.items !== null) return;
    await load(store, companyId);
    if (store.state.items === null) throw store.state.error || new Error('staff_not_loaded');
  }, [store, companyId]);

  return { ready: state.items !== null, error: state.error, items, technicians, active, byId, add, update, reload, ensure };
}
