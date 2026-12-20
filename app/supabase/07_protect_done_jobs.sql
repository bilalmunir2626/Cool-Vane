-- =====================================================================
-- HVAC app: Done jobs cannot be deleted
-- Run AFTER 06_customers_jobs.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- Why: a Done job is money in your reports. Deleting it would quietly change
-- the revenue and profit of a month that is already over.
-- Rules:
-- * A job that is Done, or was ever Done, can never be deleted (by anyone).
--   To undo it, change its status to Cancelled: its money leaves the reports,
--   and the job stays in the Cancelled list as a record.
-- * Other jobs (Scheduled, In progress, or Cancelled without ever being Done)
--   can still be deleted by the owner or an admin, as before.
-- =====================================================================

-- 1) Remember if a job was ever Done.
alter table public.jobs add column if not exists was_done boolean not null default false;

-- 2) The jobs check that runs on every save now also keeps "was done" correct.
create or replace function private.jobs_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tz text;
begin
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');

  if tg_op = 'INSERT' then
    -- Job numbers count up per company: 1, 2, 3... (shown as J-0001).
    new.number := private.next_job_number(new.company_id);
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    new.company_id := old.company_id;
    new.number := old.number;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;

  -- Once a job has been Done, it stays marked as "was done" for good.
  -- Done jobs (now or before) are kept as a record: they can be cancelled, never deleted.
  if tg_op = 'INSERT' then
    new.was_done := (new.status = 'completed');
  else
    new.was_done := coalesce(old.was_done, false) or old.status = 'completed' or new.status = 'completed';
  end if;
  new.updated_at := now();

  -- The customer (and lead) must belong to the same company.
  if not exists (select 1 from public.customers c where c.id = new.customer_id and c.company_id = new.company_id) then
    raise exception 'customer_not_found';
  end if;
  -- Source and service must be built-in ones or the company's own.
  if not private.option_ok(new.company_id, 'lead_source', new.source) then
    raise exception 'invalid_option' using hint = 'source';
  end if;
  if not private.option_ok(new.company_id, 'service', new.service) then
    raise exception 'invalid_option' using hint = 'service';
  end if;
  if new.lead_id is not null and not exists (
    select 1 from public.leads l where l.id = new.lead_id and l.company_id = new.company_id
  ) then
    new.lead_id := null;
  end if;

  -- Parts cost is always the sum of the job's parts.
  select coalesce(sum(p.total_cost), 0) into new.parts_cost from public.job_parts p where p.job_id = new.id;

  -- "Done on" is the company's own day when the job is completed.
  if new.status = 'completed' then
    if new.done_on is null then
      select c.timezone into v_tz from public.companies c where c.id = new.company_id;
      new.done_on := (now() at time zone coalesce(v_tz, 'Asia/Kuwait'))::date;
    end if;
  else
    new.done_on := null;
  end if;
  return new;
end;
$$;

-- 3) Refuse to delete a job that is or was Done.
create or replace function private.jobs_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.status = 'completed' or old.was_done)
     -- When a whole company is removed, its jobs go with it.
     and exists (select 1 from public.companies c where c.id = old.company_id) then
    raise exception 'job_locked'
      using hint = 'Done jobs cannot be deleted. Change the status to Cancelled instead.';
  end if;
  return old;
end;
$$;
revoke all on function private.jobs_before_delete() from public, anon, authenticated;

drop trigger if exists jobs_before_delete on public.jobs;
create trigger jobs_before_delete
  before delete on public.jobs
  for each row execute function private.jobs_before_delete();
