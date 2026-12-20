-- =====================================================================
-- HVAC app: Dispatch calendar (technicians + time of each job)
-- Run AFTER 07_protect_done_jobs.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- What it adds:
-- 1) public.staff: the technicians you send to jobs (name, phone, colour on the calendar).
--    Staff & Payroll will build on this same list later (salaries etc.).
--    Nobody can delete a technician: take them off the calendar instead, so old jobs
--    always keep the name of who did them.
-- 2) Each job gets: the technician, a start time and how long it takes.
--    The time is the company's own clock (e.g. 10:00 in Kuwait), on the job's day.
--
-- Who can do what:
-- * Everyone in the company can see the technicians and the calendar.
-- * Owner, admin and office staff can add or edit technicians and move jobs.
-- =====================================================================

-- ---------- Technicians ----------
create table if not exists public.staff (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  phone         text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_country text check (phone_country is null or phone_country ~ '^[A-Z]{2}$'),
  color         text not null default 'blue'
                check (color in ('blue','teal','violet','amber','rose','green','orange','indigo','cyan','slate')),
  active        boolean not null default true,
  position      integer not null default 0,
  created_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- Two technicians with the same name would be confusing on the calendar.
create unique index if not exists staff_company_name_key on public.staff (company_id, lower(btrim(name)));
create index if not exists staff_company_idx on public.staff (company_id, position);

create or replace function private.staff_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
    -- New technicians go to the end of the calendar.
    select coalesce(max(s.position), 0) + 1 into new.position from public.staff s where s.company_id = new.company_id;
  else
    new.company_id := old.company_id;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists staff_before_write on public.staff;
create trigger staff_before_write
  before insert or update on public.staff
  for each row execute function private.staff_before_write();

alter table public.staff enable row level security;

drop policy if exists "members can read staff" on public.staff;
create policy "members can read staff" on public.staff for select to authenticated
  using ((select private.is_member(company_id)));
drop policy if exists "office can add staff" on public.staff;
create policy "office can add staff" on public.staff for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can edit staff" on public.staff;
create policy "office can edit staff" on public.staff for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

-- No delete on purpose (see the top of this file).
revoke all on public.staff from anon, authenticated;
grant select, insert, update on public.staff to authenticated;

-- ---------- Technician, start time and length of each job ----------
alter table public.jobs add column if not exists technician_id uuid references public.staff(id) on delete set null;
alter table public.jobs add column if not exists start_time time(0);
alter table public.jobs add column if not exists duration_min integer not null default 60;
create index if not exists jobs_company_tech_day_idx on public.jobs (company_id, technician_id, scheduled_on);

-- Safety checks, so wrong times can never be saved (even by mistake from another app).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_duration_ok' and conrelid = 'public.jobs'::regclass) then
    alter table public.jobs add constraint jobs_duration_ok
      check (duration_min between 15 and 1440 and duration_min % 5 = 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_start_time_ok' and conrelid = 'public.jobs'::regclass) then
    alter table public.jobs add constraint jobs_start_time_ok
      check (start_time is null or (extract(second from start_time) = 0 and extract(minute from start_time)::integer % 5 = 0));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_ends_same_day' and conrelid = 'public.jobs'::regclass) then
    alter table public.jobs add constraint jobs_ends_same_day
      check (start_time is null or (extract(hour from start_time)::integer * 60 + extract(minute from start_time)::integer + duration_min) <= 1440);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_time_needs_day' and conrelid = 'public.jobs'::regclass) then
    alter table public.jobs add constraint jobs_time_needs_day
      check (start_time is null or scheduled_on is not null);
  end if;
end;
$$;

-- Runs on every job save, after the main job check (triggers run in name order).
create or replace function private.jobs_dispatch_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_start integer;
begin
  -- A job with no day has no time either.
  if new.scheduled_on is null then
    new.start_time := null;
  end if;
  new.duration_min := coalesce(new.duration_min, 60);
  if new.duration_min < 15 or new.duration_min > 1440 or new.duration_min % 5 <> 0 then
    raise exception 'invalid_time' using hint = 'duration';
  end if;
  if new.start_time is not null then
    v_start := extract(hour from new.start_time)::integer * 60 + extract(minute from new.start_time)::integer;
    if extract(second from new.start_time) <> 0 or v_start % 5 <> 0 then
      raise exception 'invalid_time' using hint = 'start';
    end if;
    if v_start + new.duration_min > 1440 then
      raise exception 'invalid_time' using hint = 'ends_after_midnight';
    end if;
  end if;
  -- The technician must be one of this company's own.
  if new.technician_id is not null and not exists (
    select 1 from public.staff s where s.id = new.technician_id and s.company_id = new.company_id
  ) then
    raise exception 'technician_not_found';
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_dispatch_check on public.jobs;
create trigger jobs_dispatch_check
  before insert or update on public.jobs
  for each row execute function private.jobs_dispatch_check();

-- ---------- Save a job in one step (now with technician and time) ----------
-- Same as before, plus technician_id, start_time and duration_min.
-- When editing, a value that is not sent is kept as it was.
create or replace function public.save_job(
  p_company_id   uuid,
  p_job_id       uuid,
  p_customer_id  uuid,
  p_new_customer jsonb,
  p_job          jsonb,
  p_parts        jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_customer uuid := p_customer_id;
  v_job      uuid := p_job_id;
  v_lead     uuid := nullif(p_job->>'lead_id', '')::uuid;
begin
  if v_customer is null then
    if p_new_customer is null then
      raise exception 'customer_not_found';
    end if;
    insert into public.customers (company_id, name, phone, phone_country, area, address, lead_id)
    values (
      p_company_id,
      p_new_customer->>'name',
      nullif(p_new_customer->>'phone', ''),
      nullif(p_new_customer->>'phone_country', ''),
      p_new_customer->>'area',
      p_new_customer->>'address',
      v_lead
    )
    returning id into v_customer;
  end if;

  if v_job is null then
    insert into public.jobs (company_id, customer_id, lead_id, source, service, description, status, scheduled_on, done_on, charge, notes,
                             technician_id, start_time, duration_min)
    values (
      p_company_id,
      v_customer,
      v_lead,
      nullif(p_job->>'source', ''),
      nullif(p_job->>'service', ''),
      p_job->>'description',
      coalesce(nullif(p_job->>'status', ''), 'scheduled'),
      nullif(p_job->>'scheduled_on', '')::date,
      nullif(p_job->>'done_on', '')::date,
      coalesce(nullif(p_job->>'charge', '')::numeric, 0),
      p_job->>'notes',
      nullif(p_job->>'technician_id', '')::uuid,
      nullif(p_job->>'start_time', '')::time,
      coalesce(nullif(p_job->>'duration_min', '')::integer, 60)
    )
    returning id into v_job;
  else
    update public.jobs set
      customer_id   = v_customer,
      source        = nullif(p_job->>'source', ''),
      service       = nullif(p_job->>'service', ''),
      description   = p_job->>'description',
      status        = coalesce(nullif(p_job->>'status', ''), status),
      scheduled_on  = nullif(p_job->>'scheduled_on', '')::date,
      done_on       = nullif(p_job->>'done_on', '')::date,
      charge        = coalesce(nullif(p_job->>'charge', '')::numeric, 0),
      notes         = p_job->>'notes',
      technician_id = case when p_job ? 'technician_id' then nullif(p_job->>'technician_id', '')::uuid else technician_id end,
      start_time    = case when p_job ? 'start_time' then nullif(p_job->>'start_time', '')::time else start_time end,
      duration_min  = case when p_job ? 'duration_min' then coalesce(nullif(p_job->>'duration_min', '')::integer, duration_min) else duration_min end
    where id = v_job and company_id = p_company_id;
    if not found then
      raise exception 'not_allowed';
    end if;
    delete from public.job_parts where job_id = v_job;
  end if;

  insert into public.job_parts (company_id, job_id, name, quantity, unit_cost, position)
  select p_company_id, v_job, x->>'name', (x->>'quantity')::numeric, coalesce(nullif(x->>'unit_cost', '')::numeric, 0), t.ord::integer
  from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) with ordinality as t(x, ord);

  -- A job made from a lead links the lead to its customer. A lead that was still open becomes Won.
  if v_lead is not null then
    update public.leads set
      customer_id = v_customer,
      stage = case when stage in ('new','contacted','quote_sent') then 'won' else stage end
    where id = v_lead and company_id = p_company_id;
  end if;
  return v_job;
end;
$$;
revoke all on function public.save_job(uuid, uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_job(uuid, uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

-- Tell the API about the new table and columns straight away.
notify pgrst, 'reload schema';
