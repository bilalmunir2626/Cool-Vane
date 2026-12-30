// Reading and saving payroll in Supabase. The database refuses everyone who may not open Salaries, lets only the
// owner and admins delete, and checks every rule again (see supabase/12_payroll.sql and 14_team.sql).
import { supabase } from './supabase.js';
import { toDecimalString } from './money.js';
import { itemToRow, termsToRow } from './payroll.js';

const PAGE = 1000; // Supabase sends at most 1000 rows per request, so larger lists are read in pages.

async function fetchAll(build) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** Everyone on payroll with their salaries and one-month records, as the database keeps them (see buildPeople). */
export async function fetchPayroll(companyId) {
  const rows = (table, columns, order) =>
    fetchAll(() => supabase.from(table).select(columns).eq('company_id', companyId).order('staff_id').order(order));
  const [people, terms, items] = await Promise.all([
    rows('payroll_people', 'staff_id, since, updated_at', 'since'),
    rows('payroll_terms', 'staff_id, from_month, stopped, stopped_on, basic, housing, transport, other_allowance, pay_day, timing', 'from_month'),
    rows('payroll_items', 'id, staff_id, month, kind, amount, given_on, note, created_at, created_by', 'id'),
  ]);
  return { people, terms, items };
}

/** True when the database step for payroll (12_payroll.sql) has not been run yet. */
export function isPayrollMissing(error) {
  return error?.code === 'PGRST205' || error?.code === '42P01';
}

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

const firstDay = (month) => `${month}-01`;
const amountOrNull = (amount, currency) => (amount === null ? null : toDecimalString(amount, currency));
// The version the user was looking at: the database refuses the change if someone else saved in between.
const version = (person) => ({ p_staff_id: person.id, p_updated_at: person.updatedAt });

/** checked: the result of validatePerson. Returns the person's id in the team list. */
export function addToPayroll(companyId, { staffId, person, since, terms, firstMonth, firstAmount }, currency) {
  return call('payroll_add', {
    p_company_id: companyId,
    p_staff_id: staffId,
    p_person: person,
    p_since: since,
    p_terms: termsToRow(terms, currency),
    p_first_month: firstDay(firstMonth),
    p_first_amount: amountOrNull(firstAmount, currency),
  });
}

/** checked: the result of validateChange. */
export function saveSalary(person, { fromMonth, terms, since }, currency) {
  return call('payroll_save_salary', { ...version(person), p_from_month: firstDay(fromMonth), p_terms: termsToRow(terms, currency), p_since: since });
}

/** Takes a salary change, or a stop, away again. */
export function deleteSalaryChange(person, fromMonth) {
  return call('payroll_delete_change', { ...version(person), p_from_month: firstDay(fromMonth) });
}

/** checked: the result of validateStop. */
export function stopSalary(person, { lastDay, lastMonth, amount }, currency) {
  return call('payroll_stop', { ...version(person), p_last_day: lastDay, p_last_month: firstDay(lastMonth), p_last_amount: amountOrNull(amount, currency) });
}

/** Deletes every payroll record of a person. Returns true when the person left the team list too. */
export function deletePayroll(person) {
  return call('payroll_delete', version(person));
}

/** item: the result of validateItem. itemId: the record to change, or null for a new one. */
export function saveItem(person, itemId, item, currency) {
  return call('payroll_save_item', { ...version(person), p_item_id: itemId, p_item: itemToRow(item, currency) });
}

export function deleteItem(person, itemId) {
  return call('payroll_delete_item', { ...version(person), p_item_id: itemId });
}
