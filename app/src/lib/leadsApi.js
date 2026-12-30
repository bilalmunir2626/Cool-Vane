// Reading and saving leads in Supabase. Security rules in the database decide who may do what.
import { refusal, saveIfSame } from './saveIfSame.js';
import { supabase } from './supabase.js';

const COLUMNS =
  'id, name, phone, phone_country, area, source, service, stage, lost_reason, estimated_value, follow_up_on, notes, created_at, created_by, updated_at, stage_changed_at, closed_at';
const PAGE = 1000; // Supabase sends at most 1000 rows per request, so larger lists are read in pages.

/** Every lead of the company, newest first. */
export async function fetchLeads(companyId) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('leads')
      .select(COLUMNS)
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

export async function createLead(companyId, row) {
  const { data, error } = await supabase
    .from('leads')
    .insert({ ...row, company_id: companyId })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

const LEAD = { table: 'leads', columns: COLUMNS, what: 'lead' };

/** Saves the edit form. Fails with "lead_changed" when someone else changed the lead first (see saveIfSame). */
export const updateLead = (lead, row) => saveIfSame(LEAD, lead, row);

/** One tap on a lead. field: what must still be as the person saw it, for example 'stage'. */
export const changeLead = (lead, changes, field) => saveIfSame(LEAD, lead, changes, [field]);

export async function deleteLead(id) {
  const { data, error } = await supabase.from('leads').delete().eq('id', id).select('id');
  if (error) throw error;
  // No row back means the database refused (only the owner or an admin can delete).
  if (!data || data.length === 0) throw refusal('not_allowed');
}
