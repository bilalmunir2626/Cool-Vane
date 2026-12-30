// The names of the people in the team, for "Added by". Read once, when the first panel that needs them opens.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { fetchTeamNames } from './teamApi.js';

const AGAIN_AFTER = 60_000; // someone who joined a moment ago
const stores = personalMap(); // company id -> { names, listeners, readAt }

function storeFor(companyId) {
  if (!stores.has(companyId)) stores.set(companyId, { names: null, listeners: new Set(), readAt: 0 });
  return stores.get(companyId);
}

function load(store, companyId) {
  store.readAt = Date.now();
  fetchTeamNames(companyId)
    .then((names) => {
      store.names = names;
      store.listeners.forEach((fn) => fn());
    })
    .catch(() => {}); // the panel is complete without it
}

/**
 * ids: who added the records on screen. Returns nameOf(id): the name, or null when it is not known or when
 * there is only one person in the team, because then it says nothing.
 */
export function useTeamNames(ids) {
  const { company } = useAuth();
  const store = storeFor(company.id);
  const names = useSyncExternalStore(
    useCallback(
      (fn) => {
        store.listeners.add(fn);
        return () => store.listeners.delete(fn);
      },
      [store],
    ),
    () => store.names,
  );

  const unknown = ids.some((id) => id && !names?.[id]);
  useEffect(() => {
    if (unknown && Date.now() - store.readAt > AGAIN_AFTER) load(store, company.id);
  }, [unknown, store, company.id]);

  const several = names && Object.keys(names).length > 1;
  return useCallback((id) => (several && id && names[id]) || null, [several, names]);
}
