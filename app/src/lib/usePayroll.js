// Payroll, loaded once and shared by the Dashboard and the Staff & Payroll page.
// Salaries are private: only people who may open Salaries or Reports load them, and another user
// on the same computer never gets the previous user's copy.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { buildPeople } from './payroll.js';
import { fetchPayroll, isPayrollMissing } from './payrollApi.js';

const NOTHING = { people: [], terms: [], items: [] };
const stores = personalMap(); // "company:user" -> { state, listeners, loading }

function storeFor(key) {
  if (!stores.has(key)) stores.set(key, { state: { data: null, error: null, missing: false }, listeners: new Set(), loading: null });
  return stores.get(key);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

function load(store, companyId) {
  if (!store.loading) {
    store.loading = fetchPayroll(companyId)
      .then((data) => setState(store, { data, error: null, missing: false }))
      .catch((error) => setState(store, isPayrollMissing(error) ? { data: NOTHING, error: null, missing: true } : { error }))
      .finally(() => {
        store.loading = null;
      });
  }
  return store.loading;
}

/** enabled: false on a screen that only sometimes needs the salaries. */
export function usePayroll({ enabled = true } = {}) {
  const { company, can, user } = useAuth();
  const companyId = company.id;
  const allowed = enabled && can('payroll', 'reports');
  const store = storeFor(`${companyId}:${user?.id}`);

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
    if (allowed && store.state.data === null) load(store, companyId);
  }, [store, companyId, allowed]);

  const people = useMemo(() => (allowed && state.data ? buildPeople(state.data, company.currency) : []), [allowed, state.data, company.currency]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  // Quietly fetch again. What is on screen stays until the new data arrives.
  const reload = useCallback(() => (allowed ? load(store, companyId) : Promise.resolve()), [allowed, store, companyId]);

  /**
   * Saves something, then reads payroll again so every number on screen comes from the database.
   * Fails when the save fails (and then quietly reads the latest, in case someone else changed it).
   */
  const change = useCallback(
    async (save) => {
      const readAgain = async () => {
        // A read that started before the save could still be on its way: wait for it first.
        if (store.loading) await store.loading;
        await load(store, companyId);
      };
      let result;
      try {
        result = await save();
      } catch (err) {
        readAgain();
        throw err;
      }
      await readAgain();
      // Saved, but the new numbers can't be read: never leave the old ones on screen.
      if (store.state.error) setState(store, { data: null });
      return result;
    },
    [store, companyId],
  );

  return { allowed, ready: state.data !== null, error: state.error, missing: state.missing, people, byId, reload, change };
}
