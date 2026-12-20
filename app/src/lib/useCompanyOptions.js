// The company's own lead sources and services, loaded once and shared by every screen.
// Adding one in a form makes it appear straight away everywhere (list filter, board, Settings).
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useI18n } from '../i18n/I18nProvider.jsx';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';
import { OPTION_KINDS, findSameLabel, optionChoices, tidyLabel } from './options.js';
import { createOption, fetchOptions, updateOption } from './optionsApi.js';

const stores = new Map(); // company id -> { state, listeners, loading }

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
    store.loading = fetchOptions(companyId)
      .then((items) => setState(store, { items, error: null }))
      .catch((error) => setState(store, { error }))
      .finally(() => {
        store.loading = null;
      });
  }
  return store.loading;
}

// Built-in names in both languages, so "واتساب" typed in English mode is still found as WhatsApp.
const builtInNames = (group) => Object.fromEntries(Object.keys(en[group]).map((k) => [k, [en[group][k], ar[group][k]]]));
const NAMES = { lead_source: builtInNames('sources'), service: builtInNames('services') };

export function useCompanyOptions() {
  const { t } = useI18n();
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
  const byId = useMemo(() => new Map(items.map((o) => [o.id, o])), [items]);

  /** Name to show for a stored value (built-in key or your own id). */
  const label = useCallback(
    (kind, value) => {
      if (!value) return '';
      if (OPTION_KINDS[kind].builtIn.includes(value)) return t(`${OPTION_KINDS[kind].group}.${value}`);
      return byId.get(value)?.label || '—';
    },
    [byId, t],
  );

  /** Chips for a form: [{ value, label, own }]. */
  const choices = useCallback(
    (kind, keep = null) => optionChoices(kind, items, { keep }).map((o) => ({ ...o, label: o.own ? o.label : label(kind, o.value) })),
    [items, label],
  );

  /**
   * Add a new name. If it already exists (any language, any capitals) that one is returned instead,
   * and a hidden one is shown again. Returns { value, label, existed }.
   */
  const add = useCallback(
    async (kind, rawLabel) => {
      const name = tidyLabel(rawLabel);
      const nameOf = (value) =>
        OPTION_KINDS[kind].builtIn.includes(value)
          ? t(`${OPTION_KINDS[kind].group}.${value}`)
          : (store.state.items || []).find((o) => o.id === value)?.label || name;
      const existing = findSameLabel(kind, name, store.state.items || [], NAMES[kind]);
      if (existing) {
        if (existing.hidden) {
          try {
            const row = await updateOption(existing.value, { hidden: false });
            setState(store, { items: store.state.items.map((o) => (o.id === row.id ? row : o)) });
          } catch {
            // Office staff cannot un-hide; the old one is still selected for this record.
          }
        }
        return { value: existing.value, label: nameOf(existing.value), existed: true };
      }
      try {
        const row = await createOption(companyId, kind, name);
        setState(store, { items: [...(store.state.items || []), row] });
        return { value: row.id, label: row.label, existed: false };
      } catch (err) {
        // Someone else added the same name a moment ago: reload and use theirs.
        if (err?.code === '23505') {
          await load(store, companyId);
          const again = findSameLabel(kind, name, store.state.items || [], NAMES[kind]);
          if (again) return { value: again.value, label: nameOf(again.value), existed: true };
        }
        throw err;
      }
    },
    [store, companyId, t],
  );

  /** Rename or hide/show (Settings). */
  const update = useCallback(
    async (id, changes) => {
      const row = await updateOption(id, changes);
      setState(store, { items: store.state.items.map((o) => (o.id === row.id ? row : o)) });
      return row;
    },
    [store],
  );

  const reload = useCallback(() => load(store, companyId), [store, companyId]);

  /** Resolves once the list is loaded (fails if it cannot be loaded), so a page can wait for it with its own data. */
  const ensure = useCallback(async () => {
    if (store.state.items !== null) return;
    await load(store, companyId);
    if (store.state.items === null) throw store.state.error || new Error('options_not_loaded');
  }, [store, companyId]);

  return { ready: state.items !== null, error: state.error, items, label, choices, add, update, reload, ensure, names: NAMES };
}
