// The company's parts list with stock, shared by every screen that offers parts (the job form).
// Only the office loads it: technicians can't see parts.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { personalMap } from './memory.js';
import { fetchParts } from './partsApi.js';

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
    store.loading = fetchParts(companyId)
      .then((items) => setState(store, { items, error: null }))
      .catch((error) => setState(store, { error }))
      .finally(() => {
        store.loading = null;
      });
  }
  return store.loading;
}

/** Put a part saved on the Parts page into the shared list straight away. */
export function rememberPart(companyId, part) {
  const store = storeFor(companyId);
  if (!store.state.items) return;
  const list = store.state.items;
  setState(store, { items: list.some((p) => p.id === part.id) ? list.map((p) => (p.id === part.id ? part : p)) : [...list, part] });
}

export function forgetPart(companyId, id) {
  const store = storeFor(companyId);
  if (store.state.items) setState(store, { items: store.state.items.filter((p) => p.id !== id) });
}

export function useParts({ enabled = true } = {}) {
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
    if (enabled && store.state.items === null) load(store, companyId);
  }, [store, companyId, enabled]);

  const items = useMemo(() => state.items || [], [state.items]);
  const byId = useMemo(() => new Map(items.map((p) => [p.id, p])), [items]);
  const active = useMemo(() => items.filter((p) => p.active), [items]);
  // Quietly fetch again (stock changes when jobs are saved). The old list stays while loading.
  const reload = useCallback(() => load(store, companyId), [store, companyId]);

  return { ready: state.items !== null, error: state.error, items, active, byId, reload };
}
