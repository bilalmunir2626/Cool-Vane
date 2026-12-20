// Reading and saving customers and jobs in Supabase. Security rules in the database decide who may do what.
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

const CUSTOMER_COLUMNS = 'id, name, phone, phone_country, area, address, notes, lead_id, created_at';
// updated_at lets the calendar notice when someone else changed the same job first.
// invoices: the job's invoices (number and status), so a Done job shows its invoice.
// Technicians are not allowed to see invoices, so for them this list is always empty.
export const JOB_COLUMNS =
  'id, number, customer_id, lead_id, source, service, description, status, was_done, scheduled_on, done_on, charge, parts_cost, notes, technician_id, start_time, duration_min, created_at, updated_at, customer:customers(id, name, phone, area, address), invoices(id, number, status)';

// ---------- Customers ----------
export function fetchCustomers(companyId) {
  return fetchAll(() =>
    supabase.from('customers').select(CUSTOMER_COLUMNS).eq('company_id', companyId).order('name', { ascending: true }).order('id'),
  );
}

export async function createCustomer(companyId, row) {
  const { data, error } = await supabase.from('customers').insert({ ...row, company_id: companyId }).select(CUSTOMER_COLUMNS).single();
  if (error) throw error;
  return data;
}

export async function updateCustomer(id, row) {
  const { data, error } = await supabase.from('customers').update(row).eq('id', id).select(CUSTOMER_COLUMNS).single();
  if (error) throw error;
  return data;
}

export async function deleteCustomer(id) {
  const { data, error } = await supabase.from('customers').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
}

/** One lead, to start a job from it (includes the customer it is already linked to). */
export async function fetchLead(id) {
  const { data, error } = await supabase
    .from('leads')
    .select('id, name, phone, phone_country, area, source, service, stage, notes, customer_id')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// ---------- Jobs ----------
/** Light list of every job: enough for customer totals (jobs, spent, last visit). */
export function fetchJobSummaries(companyId) {
  return fetchAll(() =>
    supabase.from('jobs').select('id, number, customer_id, service, status, scheduled_on, done_on, charge').eq('company_id', companyId).order('number'),
  );
}

/** Jobs still to do (scheduled or in progress), for the dashboard. */
export function fetchActiveJobs(companyId) {
  return fetchAll(() =>
    supabase
      .from('jobs')
      .select('id, number, status, scheduled_on')
      .eq('company_id', companyId)
      .in('status', ['scheduled', 'in_progress'])
      .order('number'),
  );
}

export function fetchJobs(companyId) {
  return fetchAll(() =>
    supabase.from('jobs').select(JOB_COLUMNS).eq('company_id', companyId).order('number', { ascending: false }),
  );
}

export async function fetchJob(id) {
  const { data, error } = await supabase.from('jobs').select(JOB_COLUMNS).eq('id', id).single();
  if (error) throw error;
  return data;
}

/** Same as fetchJob, but null when the job no longer exists. */
export async function findJob(id) {
  const { data, error } = await supabase.from('jobs').select(JOB_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchJobParts(jobId) {
  const { data, error } = await supabase
    .from('job_parts')
    .select('id, name, quantity, unit_cost, total_cost, position')
    .eq('job_id', jobId)
    .order('position');
  if (error) throw error;
  return data;
}

/** Jobs made from a lead (to show "Job J-0007" on a won lead). */
export async function fetchJobsForLead(leadId) {
  const { data, error } = await supabase.from('jobs').select('id, number, status').eq('lead_id', leadId).order('number');
  if (error) throw error;
  return data;
}

/**
 * Saves the customer (when new), the job and its parts in one step: all or nothing.
 * Returns the saved job, read back with its customer.
 */
export async function saveJob({ companyId, jobId = null, customerId = null, newCustomer = null, job, parts }) {
  const { data: id, error } = await supabase.rpc('save_job', {
    p_company_id: companyId,
    p_job_id: jobId,
    p_customer_id: customerId,
    p_new_customer: newCustomer,
    p_job: job,
    p_parts: parts,
  });
  if (error) throw error;
  return fetchJob(id);
}

export async function updateJob(id, changes) {
  const { data, error } = await supabase.from('jobs').update(changes).eq('id', id).select(JOB_COLUMNS).single();
  if (error) throw error;
  return data;
}

export async function deleteJob(id) {
  const { data, error } = await supabase.from('jobs').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
}

/** Money of jobs completed between two days (for the dashboard). */
export function fetchCompletedJobs(companyId, first, last) {
  return fetchAll(() =>
    supabase
      .from('jobs')
      .select('id, number, status, done_on, charge, parts_cost')
      .eq('company_id', companyId)
      .eq('status', 'completed')
      .gte('done_on', first)
      .lte('done_on', last)
      .order('number'),
  );
}
