// Reading and saving for the dispatch calendar: the team, the jobs of the days on screen,
// and moving a job. Security rules in the database decide who may do what.
import { supabase } from './supabase.js';
import { JOB_COLUMNS, findJob } from './jobsApi.js';

const PAGE = 1000;
async function fetchAll(build) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

const BASE_COLUMNS = 'id, name, phone, phone_country, color, active, position, created_at';
const ALL_COLUMNS = `${BASE_COLUMNS}, is_technician, job_title`;
let staffColumns = ALL_COLUMNS; // the ones this database has

// ---------- The team: technicians, and office staff who are only on payroll ----------
export async function fetchStaff(companyId) {
  const read = (columns) => fetchAll(() => supabase.from('staff').select(columns).eq('company_id', companyId).order('position').order('id'));
  try {
    const rows = await read(ALL_COLUMNS);
    staffColumns = ALL_COLUMNS;
    return rows;
  } catch (error) {
    // The database step for payroll (12_payroll.sql) has not been run yet: everyone is a technician.
    if (error?.code !== '42703') throw error;
    staffColumns = BASE_COLUMNS;
    return read(BASE_COLUMNS);
  }
}

export async function createStaff(companyId, row) {
  const { data, error } = await supabase.from('staff').insert({ ...row, company_id: companyId }).select(staffColumns).single();
  if (error) throw error;
  return data;
}

export async function updateStaff(id, changes) {
  const { data, error } = await supabase.from('staff').update(changes).eq('id', id).select(staffColumns).maybeSingle();
  if (error) throw error;
  if (!data) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
  return data;
}

// ---------- Jobs ----------
/** Every job booked on these days (both included), except cancelled ones. */
export function fetchJobsBetween(companyId, from, to) {
  return fetchAll(() =>
    supabase
      .from('jobs')
      .select(JOB_COLUMNS)
      .eq('company_id', companyId)
      .neq('status', 'cancelled')
      .gte('scheduled_on', from)
      .lte('scheduled_on', to)
      .order('scheduled_on')
      .order('number'),
  );
}

/** Jobs still to do that need a slot: no day yet, or their day has passed. */
export function fetchJobsToSchedule(companyId, today) {
  return fetchAll(() =>
    supabase
      .from('jobs')
      .select(JOB_COLUMNS)
      .eq('company_id', companyId)
      .in('status', ['scheduled', 'in_progress'])
      .or(`scheduled_on.is.null,scheduled_on.lt.${today}`)
      .order('number'),
  );
}

/**
 * Moves a job (day, time, technician or length). It only saves if nobody else changed the job
 * since it was loaded; otherwise it fails with code 'job_changed' and err.fresh = the job as it is now.
 */
export async function moveJob(job, changes) {
  const { data, error } = await supabase
    .from('jobs')
    .update(changes)
    .eq('id', job.id)
    .eq('updated_at', job.updated_at)
    .select(JOB_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;
  // Nothing was saved: find out why.
  const fresh = await findJob(job.id);
  let code = 'job_changed';
  if (!fresh) code = 'job_not_found';
  else if (fresh.updated_at === job.updated_at) code = 'not_allowed';
  const err = new Error(code);
  err.code = code;
  err.fresh = fresh;
  throw err;
}
