// Reading and saving the company's own lead sources and services.
import { supabase } from './supabase.js';

const COLUMNS = 'id, kind, label, hidden, created_at';

export async function fetchOptions(companyId) {
  const { data, error } = await supabase
    .from('company_options')
    .select(COLUMNS)
    .eq('company_id', companyId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function createOption(companyId, kind, label) {
  const { data, error } = await supabase.from('company_options').insert({ company_id: companyId, kind, label }).select(COLUMNS).single();
  if (error) throw error;
  return data;
}

/** Rename or hide/show (owner or admin). */
export async function updateOption(id, changes) {
  const { data, error } = await supabase.from('company_options').update(changes).eq('id', id).select(COLUMNS);
  if (error) throw error;
  if (!data || data.length === 0) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
  return data[0];
}
