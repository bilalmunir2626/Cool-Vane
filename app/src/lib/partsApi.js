// Reading and saving parts and stock in Supabase. Security rules in the database decide who may do what
// (technicians can't see parts at all).
import { refusal, versionOf } from './saveIfSame.js';
import { supabase } from './supabase.js';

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

// Each part with its stock, worked out by the database (parts_stock).
const PART_COLUMNS = 'id, name, code, unit, unit_cost, sell_price, track_stock, low_at, active, notes, created_at, created_by, updated_at, in_stock, reserved, used, job_lines, sale_lines';
const MOVE_COLUMNS = 'id, part_id, kind, quantity, unit_cost, cost, supplier, note, moved_on, created_at, created_by';

export function fetchParts(companyId) {
  return fetchAll(() => supabase.from('parts_stock').select(PART_COLUMNS).eq('company_id', companyId).order('name').order('id'));
}

export async function fetchPart(id) {
  const { data, error } = await supabase.from('parts_stock').select(PART_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Adds or edits a part (and, for a new part, its starting stock) in one step. Returns the part with its stock.
 * before (editing): the part as it was when the form opened. When someone else changed it since, this fails with
 * "part_changed" and err.fresh = the part as it is now.
 */
export async function savePart({ companyId, before = null, part, opening = null }) {
  const { data: id, error } = await supabase.rpc('save_part', {
    p_company_id: companyId,
    p_part_id: before?.id ?? null,
    p_part: part,
    p_opening: opening,
    p_expected_updated_at: before && versionOf(before),
  });
  if (error?.message === 'part_changed') throw refusal('part_changed', await fetchPart(before.id));
  if (error) throw error;
  return fetchPart(id);
}

export async function setPartActive(id, active) {
  const { data, error } = await supabase.from('parts').update({ active }).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw refusal('not_allowed');
  return fetchPart(id);
}

export async function deletePart(id) {
  const { data, error } = await supabase.from('parts').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw refusal('not_allowed');
}

/** Add stock, take stock out, or correct the count (see record_stock in 11_parts.sql). Returns the part with its new stock. */
export async function recordStock(partId, row) {
  const { data: moveId, error } = await supabase.rpc('record_stock', { p_part_id: partId, ...row });
  if (error) throw error;
  return { moveId, part: await fetchPart(partId) };
}

export function fetchPartMoves(partId) {
  return fetchAll(() =>
    supabase.from('part_moves').select(MOVE_COLUMNS).eq('part_id', partId).order('moved_on', { ascending: false }).order('created_at', { ascending: false }),
  );
}

async function read(name, partId) {
  const { data, error } = await supabase.rpc(name, { p_part_id: partId });
  if (error) throw error;
  return data;
}

// These two come from database functions, because Parts can be open for someone who may not open Jobs or Invoices.
/** Job lines that use this part, with their job (number, status, days, customer's name). */
export const fetchPartUses = (partId) => read('part_uses', partId);

/** Invoice lines (invoices without a job) that sold this part. */
export const fetchPartSales = (partId) => read('part_sales', partId);

export async function deleteMove(id) {
  const { data, error } = await supabase.from('part_moves').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw refusal('not_allowed');
}

/** Stock taken out without a job between two company days: its cost comes off that month's profit. */
export function fetchStockOuts(companyId, first, last) {
  return fetchAll(() =>
    supabase
      .from('part_moves')
      .select('id, kind, cost, moved_on')
      .eq('company_id', companyId)
      .eq('kind', 'out')
      .gte('moved_on', first)
      .lte('moved_on', last)
      .order('id'),
  );
}
