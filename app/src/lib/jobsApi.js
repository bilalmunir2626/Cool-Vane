// Reading and saving customers and jobs in Supabase. Security rules in the database decide who may do what.
import { refusal, saveIfSame, versionOf } from './saveIfSame.js';
import { supabase } from './supabase.js';
import { photoPaths, removeFiles } from './visitApi.js';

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

const CUSTOMER_COLUMNS = 'id, name, phone, phone_country, area, address, notes, lead_id, created_at, created_by, updated_at';
// updated_at lets a save notice when someone else changed the same job first.
// invoices: the job's invoices (id, number and status), so a Done job shows its invoice. They come from the
// database function job_invoices, because Jobs can be open for someone who may not open Invoices.
export const JOB_COLUMNS =
  'id, number, customer_id, lead_id, source, service, description, status, was_done, scheduled_on, done_on, charge, parts_cost, parts_price, parts_sold_cost, notes, technician_id, start_time, duration_min, created_at, created_by, updated_at, customer:customers(id, name, phone, area, address), invoices:job_invoices';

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

/** Fails with "customer_changed" when someone else changed the customer first (see saveIfSame). */
export const updateCustomer = (customer, row) => saveIfSame({ table: 'customers', columns: CUSTOMER_COLUMNS, what: 'customer' }, customer, row);

export async function deleteCustomer(id) {
  const { data, error } = await supabase.from('customers').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw refusal('not_allowed');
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
    .select('id, part_id, name, quantity, unit_cost, total_cost, unit_price, price_total, position')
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
 * before (editing): the job as it was when the form opened. When someone else changed it since, this fails with
 * "job_changed" and err.fresh = the job as it is now.
 * Returns the saved job, read back with its customer.
 */
export async function saveJob({ companyId, before = null, customerId = null, newCustomer = null, job, parts }) {
  const { data: id, error } = await supabase.rpc('save_job', {
    p_company_id: companyId,
    p_job_id: before?.id ?? null,
    p_customer_id: customerId,
    p_new_customer: newCustomer,
    p_job: job,
    p_parts: parts,
    p_expected_updated_at: before && versionOf(before),
  });
  if (error?.message === 'job_changed') throw refusal('job_changed', await findJob(before.id));
  if (error) throw error;
  return fetchJob(id);
}

/** A new status with one tap. */
export const changeJobStatus = (job, status) => saveIfSame({ table: 'jobs', columns: JOB_COLUMNS, what: 'job' }, job, { status, done_on: null }, ['status']);

export async function deleteJob(id) {
  const photos = await photoPaths(id);
  const { data, error } = await supabase.from('jobs').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw refusal('not_allowed');
  await removeFiles(photos); // the technician's photos are files of their own
}

/** Money of jobs completed between two days (for the dashboard). */
export function fetchCompletedJobs(companyId, first, last) {
  return fetchAll(() =>
    supabase
      .from('jobs')
      .select('id, number, status, done_on, charge, parts_cost, parts_price, parts_sold_cost')
      .eq('company_id', companyId)
      .eq('status', 'completed')
      .gte('done_on', first)
      .lte('done_on', last)
      .order('number'),
  );
}
