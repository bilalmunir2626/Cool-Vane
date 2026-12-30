// Reading and saving expenses in Supabase. The database refuses technicians, and checks every rule
// again (see supabase/13_expenses.sql).
import { refusal } from './saveIfSame.js';
import { supabase } from './supabase.js';

const PAGE = 1000; // Supabase sends at most 1000 rows per request, so larger lists are read in pages.
// updated_at lets a save notice when someone else changed the same expense first.
const COLUMNS = 'id, spent_on, amount, category, lead_source, paid_to, note, created_at, created_by, updated_at';

async function fetchAll(build) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** The expenses between two days, both included, as the database keeps them (see buildExpenses). */
export function fetchExpenses(companyId, first, last) {
  return fetchAll(() =>
    supabase.from('expenses').select(COLUMNS).eq('company_id', companyId).gte('spent_on', first).lte('spent_on', last).order('spent_on').order('id'),
  );
}

/** The dates of the oldest and the newest expense: { first, last }, both null when there are none. */
export async function fetchExpenseDates(companyId) {
  const edge = async (ascending) => {
    const { data, error } = await supabase.from('expenses').select('spent_on').eq('company_id', companyId).order('spent_on', { ascending }).limit(1);
    if (error) throw error;
    return data[0]?.spent_on ?? null;
  };
  const [first, last] = await Promise.all([edge(true), edge(false)]);
  return { first, last };
}

/** True when the database step for expenses (13_expenses.sql) has not been run yet. */
export function isExpensesMissing(error) {
  return error?.code === 'PGRST205' || error?.code === '42P01';
}

async function findExpense(id) {
  const { data, error } = await supabase.from('expenses').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

const same = (saved, row) => Object.keys(row).every((key) => (key === 'amount' ? Number(saved.amount) === Number(row.amount) : (saved[key] ?? null) === row[key]));

/** row: see expenseToRow. id: made by the form (see newId). */
export async function createExpense(companyId, id, row) {
  const { data, error } = await supabase.from('expenses').insert({ id, company_id: companyId, ...row }).select(COLUMNS).single();
  if (error?.code === '23505') {
    // The first try did reach the database, only its answer got lost. It becomes what the form says now.
    const again = await supabase.from('expenses').update(row).eq('id', id).select(COLUMNS).single();
    if (again.error) throw again.error;
    return again.data;
  }
  if (error) throw error;
  return data;
}

/** Fails with expense_changed when someone else changed or deleted it after it was loaded. */
export async function updateExpense(expense, row) {
  const { data, error } = await supabase.from('expenses').update(row).eq('id', expense.id).eq('updated_at', expense.updatedAt).select(COLUMNS);
  if (error) throw error;
  if (data.length > 0) return data[0];
  const now = await findExpense(expense.id);
  // Saved by the first try, whose answer got lost.
  if (now && same(now, row)) return now;
  throw refusal(now?.updated_at === expense.updatedAt ? 'not_allowed' : 'expense_changed');
}

/** Only for the owner and admins. Fine when it was already gone. */
export async function deleteExpense(expense) {
  const { data, error } = await supabase.from('expenses').delete().eq('id', expense.id).eq('updated_at', expense.updatedAt).select('id');
  if (error) throw error;
  if (data.length > 0) return;
  const now = await findExpense(expense.id);
  if (now) throw refusal(now.updated_at === expense.updatedAt ? 'not_allowed' : 'expense_changed');
}
