// The team, shared by the Team page and Settings. Only the owner and admins load it.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { checkFunction, fetchTeam } from './teamApi.js';

const LIVE_EVERY = 20_000; // while someone still has to open an invitation
const stores = personalMap(); // company id -> { state, listeners, loading, loadedAt }
const NOBODY = [];

function storeFor(companyId) {
  if (!stores.has(companyId)) stores.set(companyId, { state: { data: null, error: null }, listeners: new Set(), loading: null });
  return stores.get(companyId);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

function load(store, companyId) {
  if (!store.loading) {
    store.loading = fetchTeam(companyId)
      .then((data) => setState(store, { data, error: null }))
      .catch((error) => setState(store, { error }))
      .finally(() => {
        store.loading = null;
      });
  }
  return store.loading;
}

/** live: keep reading while invitations are waiting, so the page shows it when someone joins. */
export function useTeam({ live = false } = {}) {
  const { company, isAdmin } = useAuth();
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

  /** Reads the team again and returns it. What is on screen stays until the answer is here. */
  const reload = useCallback(async () => {
    if (!isAdmin) return null;
    if (store.loading) await store.loading; // it may have started before the last change
    await load(store, companyId);
    return store.state.data;
  }, [store, companyId, isAdmin]);

  useEffect(() => {
    if (isAdmin) load(store, companyId);
  }, [store, companyId, isAdmin]);

  const members = state.data?.members || NOBODY;
  const invites = state.data?.invites || NOBODY;
  const waiting = live && invites.length > 0;
  useEffect(() => {
    if (!isAdmin) return undefined;
    const check = () => {
      if (document.visibilityState === 'visible') load(store, companyId);
    };
    const timer = waiting ? setInterval(check, LIVE_EVERY) : null;
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [store, companyId, isAdmin, waiting]);

  return { ready: state.data !== null, error: state.error, members, invites, reload };
}

const CHECK_AGAIN = 5 * 60_000;
let known = null; // { at, found, email }

/** Asked three times, so a moment without internet does not look like a function that is not there. */
async function askFunction() {
  for (const wait of [0, 2_000, 5_000]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    try {
      const { email } = await checkFunction();
      return { found: true, email: Boolean(email) };
    } catch {
      // once more, or it does not answer
    }
  }
  return { found: false, email: false };
}

/**
 * Does the function "team" in Supabase answer (without it nobody can open their link), and can it send emails?
 * { found, email }, or null while we don't know yet.
 */
export function useTeamFunction() {
  const [state, setState] = useState(known);
  useEffect(() => {
    if (known && Date.now() - known.at < CHECK_AGAIN) return undefined;
    let on = true;
    askFunction().then((result) => {
      // Only a good answer is remembered: the function may be added a moment later.
      known = result.found && result.email ? { ...result, at: Date.now() } : null;
      if (on) setState(result);
    });
    return () => {
      on = false;
    };
  }, []);
  return state;
}
