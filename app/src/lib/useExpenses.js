// Expenses, read a few months at a time and shared by the Dashboard and the Expenses page.
//
// * What is on screen stays there while newer numbers are fetched.
// * Something saved here shows at once. Months that were being read at that moment may be from before
//   the save, so that answer is thrown away and they are read again.
// * Another user on the same computer never gets the previous user's copy.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { buildExpenses } from './expenses.js';
import { fetchExpenseDates, fetchExpenses, isExpensesMissing } from './expensesApi.js';
import { personalMap } from './memory.js';
import { addMonths, monthOf, monthSpan } from './months.js';

const FRESH_FOR = 30_000; // a month read less than this ago is not read again when you come back to it
const NO_DATES = { first: null, last: null };
const stores = personalMap();

function storeFor(companyId, userId, startDay) {
  const key = `${companyId}:${userId}:${startDay}`;
  if (!stores.has(key)) {
    stores.set(key, {
      companyId,
      startDay,
      // months: { '2026-12': { rows, at } }. dates: the oldest and the newest expense.
      state: { months: {}, dates: NO_DATES, error: null, missing: false },
      listeners: new Set(),
      wanted: new Set(),
      reading: null,
      saves: 0,
    });
  }
  return stores.get(key);
}

function setState(store, patch) {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((fn) => fn());
}

/** Months that follow each other are read in one go. */
function stretches(months) {
  const list = [];
  for (const month of [...months].sort()) {
    const last = list[list.length - 1];
    if (last && addMonths(last.to, 1) === month) last.to = month;
    else list.push({ from: month, to: month });
  }
  return list;
}

async function read(store) {
  const { companyId, startDay } = store;
  try {
    await null; // everything asked for at this moment goes together
    while (store.wanted.size > 0) {
      const months = [...store.wanted];
      const { saves } = store;
      store.wanted.clear();
      if (store.state.error) setState(store, { error: null }); // trying again
      try {
        const [dates, ...parts] = await Promise.all([
          fetchExpenseDates(companyId),
          ...stretches(months).map(({ from, to }) => fetchExpenses(companyId, monthSpan(from, startDay).first, monthSpan(to, startDay).last)),
        ]);
        if (saves !== store.saves) {
          months.forEach((m) => store.wanted.add(m));
          continue;
        }
        const found = Object.fromEntries(months.map((m) => [m, { rows: [], at: Date.now() }]));
        for (const row of parts.flat()) found[monthOf(row.spent_on, startDay)].rows.push(row);
        setState(store, { months: { ...store.state.months, ...found }, dates, error: null, missing: false });
      } catch (error) {
        store.wanted.clear();
        setState(store, isExpensesMissing(error) ? { months: {}, dates: NO_DATES, error: null, missing: true } : { error });
      }
    }
  } finally {
    store.reading = null;
  }
}

function want(store, months) {
  if (months.length === 0) return Promise.resolve();
  months.forEach((m) => store.wanted.add(m));
  store.reading ||= read(store);
  return store.reading;
}

/** Puts one saved expense in its month and takes its old version away. row: null when it was deleted. */
function put(store, id, row) {
  const months = Object.fromEntries(Object.entries(store.state.months).map(([m, { rows, at }]) => [m, { rows: rows.filter((r) => r.id !== id), at }]));
  let { dates } = store.state;
  if (row) {
    const day = row.spent_on;
    months[monthOf(day, store.startDay)]?.rows.push(row); // a month that was not opened yet is read when it is
    dates = { first: !dates.first || day < dates.first ? day : dates.first, last: !dates.last || day > dates.last ? day : dates.last };
  }
  setState(store, { months, dates });
}

/** from, to: the company months this screen needs ("2026-12"), both included. */
export function useExpenses(from, to = from, { enabled = true } = {}) {
  const { company, can, user, monthStart } = useAuth();
  const allowed = can('expenses', 'reports');
  const on = allowed && enabled;
  const store = storeFor(company.id, user?.id, monthStart);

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

  const months = useMemo(() => {
    const list = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) list.push(m);
    return list;
  }, [from, to]);

  // Read the months that are not here yet, and quietly read again those that were read a while ago.
  useEffect(() => {
    if (!on) return;
    const now = Date.now();
    want(
      store,
      months.filter((m) => !(store.state.months[m]?.at > now - FRESH_FOR)),
    );
  }, [store, months, on]);

  const items = useMemo(() => (on ? buildExpenses(months.flatMap((m) => state.months[m]?.rows || []), company.currency) : []), [on, months, state.months, company.currency]);

  /** Quietly reads these months again. What is on screen stays until the new numbers arrive. */
  const reload = useCallback(() => (on ? want(store, months) : Promise.resolve()), [on, store, months]);

  /**
   * Saves something. run: does the save and returns { id, row }, with row null for a deleted expense.
   * Fails when the save fails. Either way the months are read again, in case someone else changed something too.
   */
  const change = useCallback(
    async (run) => {
      try {
        const { id, row } = await run();
        store.saves += 1;
        put(store, id, row);
        return row;
      } finally {
        want(store, months);
      }
    },
    [store, months],
  );

  const ready = state.missing || months.every((m) => state.months[m]);
  return { allowed, ready, error: state.error, missing: state.missing, items, dates: state.dates, reload, change };
}
