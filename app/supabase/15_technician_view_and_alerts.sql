-- =====================================================================
-- HVAC app: Technician view and notifications
-- Run AFTER 14_team.sql, and BEFORE you push the new app files.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything. The app you have now keeps working after it.
--
-- What it adds:
-- 1) A technician can start and finish their own jobs, and leave a note, photos and the customer's signature.
-- 2) Notifications, on the phone and in the list under the bell:
--    * technicians: a new job, a job that moved, a job that was cancelled or given to someone else,
--      a reminder before each job, and the jobs of the day every morning
--    * the owner, admins and office staff with Jobs: a technician started or finished a job, a job is late,
--      a new job has no technician, and every morning one summary (jobs, follow-ups, invoices, parts)
--    Everyone switches each of them on or off for themselves. The person who made a change gets no
--    notification about it. A notification never has a price or a phone number in it.
-- 3) A small timer that looks once a minute whether something is due.
--
-- At the end you see a short list: every line must say "ready". Two lines may say "after the next step".
-- =====================================================================

-- ---------- Two parts of Supabase that are needed: a timer, and a way to call the function "alerts" ----------
-- If one of them can't be switched on, everything else still works, and the list at the end says so.
do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
exception when others then
  raise notice 'pg_cron: %', sqlerrm;
end;
$$;
do $$
begin
  grant usage on schema cron to postgres;
  grant all privileges on all tables in schema cron to postgres;
exception when others then
  raise notice 'pg_cron rights: %', sqlerrm;
end;
$$;
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net: %', sqlerrm;
end;
$$;

-- =====================================================================
-- Part 1: what a technician writes about a job
-- =====================================================================

-- One row for each job a technician started or finished. The job itself is not changed for this.
create table if not exists public.job_visits (
  job_id      uuid primary key references public.jobs(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  started_at  timestamptz,
  started_by  uuid references auth.users(id) on delete set null,
  finished_at timestamptz,
  finished_by uuid references auth.users(id) on delete set null,
  note        text check (note is null or char_length(note) <= 2000),
  -- The customer's name, and the signature as lines: [[x,y,x,y,...],...] in a box of 600 by 300.
  signed_by   text check (signed_by is null or char_length(signed_by) <= 80),
  signature   jsonb check (signature is null or (jsonb_typeof(signature) = 'array' and char_length(signature::text) <= 60000)),
  updated_at  timestamptz not null default now()
);

-- The photos are files in Storage, in the bucket "job-photos": <company id>/<job id>/<photo id>.jpg
create table if not exists public.job_photos (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  path        text not null unique check (char_length(path) <= 200),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists job_photos_job_idx on public.job_photos (job_id, created_at);

alter table public.job_visits enable row level security;
alter table public.job_photos enable row level security;
revoke all on public.job_visits from anon, authenticated;
revoke all on public.job_photos from anon, authenticated;
-- Everyone who can open Jobs can read them. Writing only works through the functions below.
grant select on public.job_visits to authenticated;
grant select on public.job_photos to authenticated;
drop policy if exists "office can read visits" on public.job_visits;
create policy "office can read visits" on public.job_visits for select to authenticated
  using (company_id = any ((select private.companies_with('jobs'))::uuid[]));
drop policy if exists "office can read job photos" on public.job_photos;
create policy "office can read job photos" on public.job_photos for select to authenticated
  using (company_id = any ((select private.companies_with('jobs'))::uuid[]));

-- The signed-in technician, or a "no".
create or replace function private.me_technician()
returns public.company_members
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me public.company_members%rowtype;
begin
  select * into v_me from public.company_members m
  where m.user_id = (select auth.uid()) and m.turned_off_at is null and m.role = 'technician'
  limit 1;
  if not found then
    raise exception 'not_allowed';
  end if;
  return v_me;
end;
$$;

-- The day it is now in a company.
create or replace function private.today_in(p_company_id uuid)
returns date
language sql stable security definer
set search_path = ''
as $$
  select (now() at time zone c.timezone)::date from public.companies c where c.id = p_company_id;
$$;

-- Can photos of this job still be added or removed by its technician? While they work on it, and on the day it was done.
create or replace function private.visit_open(p_job public.jobs)
returns boolean
language sql stable
set search_path = ''
as $$
  select p_job.status = 'in_progress' or (p_job.status = 'completed' and p_job.done_on >= private.today_in(p_job.company_id));
$$;

-- What a technician does with one of their own jobs. p_step:
--   start    "Start job"
--   undo     started by mistake: back to planned
--   finish   "Finish job", with p_data: { note, signed_by, signature }. Again on the same day: changes those three.
--   reopen   finished by mistake: back to work. Only on the same day, and not once there is an invoice.
-- Pressing twice, or an answer that got lost, does no harm. The answer is the new list of jobs.
create or replace function public.my_job(p_job_id uuid, p_step text, p_data jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    public.company_members%rowtype := private.me_technician();
  v_job   public.jobs%rowtype;
  v_note  text  := nullif(btrim(coalesce(p_data->>'note', '')), '');
  v_name  text  := nullif(regexp_replace(btrim(coalesce(p_data->>'signed_by', '')), '\s+', ' ', 'g'), '');
  v_lines jsonb := case when jsonb_typeof(p_data->'signature') = 'array' and jsonb_array_length(p_data->'signature') > 0 then p_data->'signature' end;
begin
  if p_step is null or p_step not in ('start', 'undo', 'finish', 'reopen') then
    raise exception 'not_allowed';
  end if;
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.company_id = v_me.company_id and j.technician_id = v_me.staff_id
  for update;
  if not found then
    raise exception 'job_not_yours';
  end if;
  if v_job.status = 'cancelled' then
    raise exception 'job_cancelled';
  end if;

  if p_step = 'start' and v_job.status = 'scheduled' then
    update public.jobs set status = 'in_progress' where id = v_job.id;
    insert into public.job_visits as v (job_id, company_id, started_at, started_by)
    values (v_job.id, v_job.company_id, now(), v_me.user_id)
    on conflict (job_id) do update set started_at = now(), started_by = v_me.user_id, finished_at = null, finished_by = null, updated_at = now();

  elsif p_step = 'undo' and v_job.status = 'in_progress' then
    update public.jobs set status = 'scheduled' where id = v_job.id;
    update public.job_visits set started_at = null, started_by = null, finished_at = null, finished_by = null, updated_at = now() where job_id = v_job.id;

  elsif p_step = 'finish' then
    if v_job.status = 'completed' and not private.visit_open(v_job) then
      raise exception 'job_finished';
    end if;
    if char_length(v_note) > 2000 or char_length(v_name) > 80 or char_length(v_lines::text) > 60000 then
      raise exception 'too_long';
    end if;
    if v_job.status <> 'completed' then
      update public.jobs set status = 'completed' where id = v_job.id;
    end if;
    insert into public.job_visits as v (job_id, company_id, finished_at, finished_by, note, signed_by, signature)
    values (v_job.id, v_job.company_id, now(), v_me.user_id, v_note, v_name, v_lines)
    on conflict (job_id) do update set
      finished_at = case when v_job.status = 'completed' then coalesce(v.finished_at, now()) else now() end,
      finished_by = v_me.user_id,
      note        = v_note,
      signed_by   = v_name,
      -- A signature that is there stays, unless there is a new one or it was wiped out (null).
      signature   = case when p_data ? 'signature' then v_lines else v.signature end,
      updated_at  = now();

  elsif p_step = 'reopen' and v_job.status = 'completed' then
    if not private.visit_open(v_job) then
      raise exception 'job_finished';
    end if;
    update public.jobs set status = 'in_progress' where id = v_job.id;
    update public.job_visits set finished_at = null, finished_by = null, updated_at = now() where job_id = v_job.id;

  elsif p_step in ('start', 'undo') and v_job.status = 'completed' then
    raise exception 'job_finished';
  end if;
  return public.my_jobs();
end;
$$;

-- The technician's own jobs, as before, now with what they wrote and their photos. Never a price.
create or replace function public.my_jobs()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me    public.company_members%rowtype := private.me_technician();
  v_today date := private.today_in(v_me.company_id);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', j.id, 'number', j.number, 'status', j.status,
      'service', j.service,
      'service_name', (select o.label from public.company_options o where o.id::text = j.service and o.company_id = j.company_id),
      'description', j.description, 'notes', j.notes,
      'scheduled_on', j.scheduled_on, 'start_time', j.start_time, 'duration_min', j.duration_min, 'done_on', j.done_on,
      'customer', jsonb_build_object(
        'name', c.name, 'area', c.area, 'address', c.address,
        'phone', case when v_me.hide_phones then null else c.phone end),
      'parts', coalesce((
        select jsonb_agg(jsonb_build_object('name', p.name, 'quantity', p.quantity, 'unit', pt.unit) order by p.position, p.id)
        from public.job_parts p left join public.parts pt on pt.id = p.part_id
        where p.job_id = j.id), '[]'::jsonb),
      'visit', (
        select jsonb_build_object('started_at', v.started_at, 'finished_at', v.finished_at, 'note', v.note,
                                  'signed_by', v.signed_by, 'signed', v.signature is not null)
        from public.job_visits v where v.job_id = j.id),
      'photos', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path) order by f.created_at, f.id)
        from public.job_photos f where f.job_id = j.id), '[]'::jsonb),
      -- Finished today by mistake? Not any more once the customer has an invoice.
      'can_reopen', j.status = 'completed' and j.done_on >= v_today
        and not exists (select 1 from public.invoices i where i.job_id = j.id and i.status = 'issued')
    ) order by j.number)
    from public.jobs j
    join public.customers c on c.id = j.customer_id
    where j.company_id = v_me.company_id
      and j.technician_id = v_me.staff_id
      and (j.status in ('scheduled','in_progress')
        or (j.status = 'cancelled' and j.scheduled_on >= v_today)
        or (j.status = 'completed' and j.done_on >= v_today - 90))
  ), '[]'::jsonb);
end;
$$;

-- ---------- Photos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 5242880, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/webp', 'image/png'];

-- May the signed-in person see, add or remove this file? p_name: <company id>/<job id>/<photo id>.jpg
create or replace function private.job_photo_ok(p_name text, p_what text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me  public.company_members%rowtype;
  v_job public.jobs%rowtype;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|webp|png)$' then
    return false;
  end if;
  select * into v_me from public.company_members m
  where m.user_id = (select auth.uid()) and m.turned_off_at is null and m.company_id = split_part(p_name, '/', 1)::uuid;
  if not found then
    return false;
  end if;
  if v_me.role <> 'technician' then
    -- The office looks at them. The owner and admins can remove one.
    return case p_what
      when 'see' then private.can(v_me.company_id, 'jobs')
      when 'remove' then v_me.role in ('owner','admin')
      else false
    end;
  end if;
  select * into v_job from public.jobs j
  where j.id = split_part(p_name, '/', 2)::uuid and j.company_id = v_me.company_id and j.technician_id = v_me.staff_id;
  if not found then
    return false;
  end if;
  return p_what = 'see' or private.visit_open(v_job);
end;
$$;

drop policy if exists "job photos: see" on storage.objects;
create policy "job photos: see" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and private.job_photo_ok(name, 'see'));
drop policy if exists "job photos: add" on storage.objects;
create policy "job photos: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and private.job_photo_ok(name, 'add'));
drop policy if exists "job photos: remove" on storage.objects;
create policy "job photos: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and private.job_photo_ok(name, 'remove'));

-- Puts an uploaded photo with the job. At most 12 for one job. Answers with the photo.
create or replace function public.job_photo_add(p_path text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    public.company_members%rowtype := private.me_technician();
  v_job   uuid;
  v_photo public.job_photos%rowtype;
begin
  if not private.job_photo_ok(p_path, 'add') then
    raise exception 'job_not_yours';
  end if;
  v_job := split_part(p_path, '/', 2)::uuid;
  perform 1 from public.jobs j where j.id = v_job for update;
  select * into v_photo from public.job_photos f where f.path = p_path;
  if not found then
    if (select count(*) from public.job_photos f where f.job_id = v_job) >= 12 then
      raise exception 'too_many_photos';
    end if;
    insert into public.job_photos (job_id, company_id, path, created_by)
    values (v_job, v_me.company_id, p_path, v_me.user_id) returning * into v_photo;
  end if;
  return jsonb_build_object('id', v_photo.id, 'path', v_photo.path);
end;
$$;

-- Takes a photo away from the job. Answers with its path, so the app can remove the file too.
create or replace function public.job_photo_remove(p_photo_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  select f.path into v_path from public.job_photos f where f.id = p_photo_id;
  if not found then
    return null; -- gone already
  end if;
  if not private.job_photo_ok(v_path, 'remove') then
    raise exception 'not_allowed';
  end if;
  delete from public.job_photos f where f.id = p_photo_id;
  return v_path;
end;
$$;

revoke all on function public.my_job(uuid, text, jsonb)   from public, anon;
revoke all on function public.my_jobs()                   from public, anon;
revoke all on function public.job_photo_add(text)         from public, anon;
revoke all on function public.job_photo_remove(uuid)      from public, anon;
grant execute on function public.my_job(uuid, text, jsonb) to authenticated;
grant execute on function public.my_jobs()                 to authenticated;
grant execute on function public.job_photo_add(text)       to authenticated;
grant execute on function public.job_photo_remove(uuid)    to authenticated;

-- =====================================================================
-- Part 2: notifications
-- Everything is kept where the browser can't reach it. The functions below are the only way in.
-- =====================================================================

-- The people who get notifications: everyone who opened the app since this step, with what they switched off.
create table if not exists private.alert_people (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  off        text[] not null default '{}',
  -- The hour of the morning summary, on the company's clock.
  morning_at smallint not null default 7 check (morning_at between 4 and 12),
  created_at timestamptz not null default now()
);

-- The list under the bell.
create table if not exists private.alerts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null,
  kind       text not null,
  job_id     uuid,
  data       jsonb not null default '{}'::jsonb,
  -- The same thing is never told twice.
  once_key   text,
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  unique (user_id, once_key)
);
create index if not exists alerts_user_idx on private.alerts (user_id, id desc);
create index if not exists alerts_time_idx on private.alerts (created_at);

-- The phones and computers where someone tapped "Turn on notifications".
create table if not exists private.push_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  lang       text not null default 'en' check (lang in ('en','ar')),
  -- The web address of the app on this device. A tap on a notification opens it.
  app        text not null,
  -- The sign-in this belongs to. After signing out, nothing is sent any more.
  session_id uuid,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now(),
  sent_at    timestamptz,
  problem    text
);
create index if not exists push_devices_user_idx on private.push_devices (user_id);

-- What still has to be sent.
create table if not exists private.push_queue (
  id         bigint generated always as identity primary key,
  alert_id   bigint not null references private.alerts(id) on delete cascade,
  device_id  uuid not null references private.push_devices(id) on delete cascade,
  tries      integer not null default 0,
  next_at    timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists push_queue_next_idx on private.push_queue (next_at);
create index if not exists push_queue_alert_idx on private.push_queue (alert_id);
create index if not exists push_queue_device_idx on private.push_queue (device_id);

-- The keys that sign the notifications, and the address of the function "alerts". The function fills this in by itself.
create table if not exists private.push_setup (
  only_one    boolean primary key default true check (only_one),
  public_key  text not null,
  private_key text not null,
  run_key     text not null,
  url         text not null,
  created_at  timestamptz not null default now()
);

-- Jobs that changed a moment ago, with how they were before. Someone who drags a job three times, or takes a
-- change back, causes one notification or none: we look at the difference once it is quiet for 8 seconds.
create table if not exists private.job_changes (
  job_id     uuid primary key,
  company_id uuid not null,
  is_new     boolean not null default false,
  before     jsonb,
  -- Filled in when the job was deleted.
  gone       jsonb,
  changed_by uuid,
  -- The technician who started or finished it.
  worker     uuid,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists job_changes_time_idx on private.job_changes (changed_at);

do $$
declare
  t text;
begin
  foreach t in array array['alert_people','alerts','push_devices','push_queue','push_setup','job_changes'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end;
$$;

-- ---------- Making a notification ----------
-- Can this member open a section? The same rule as private.can, for someone else than the signed-in person.
create or replace function private.member_can(p_member public.company_members, p_section text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select p_member.role in ('owner','admin')
      or (p_member.role = 'office' and p_section = any (coalesce(p_member.sections, private.standard_sections())));
$$;

-- p_switch: the switch in Settings this belongs to. p_keep: how long it is still worth sending.
create or replace function private.add_alert(
  p_company_id uuid, p_user_id uuid, p_switch text, p_kind text, p_job_id uuid, p_data jsonb, p_once text, p_keep interval, p_now timestamptz
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_user_id is null or not exists (
    select 1 from private.alert_people a where a.user_id = p_user_id and (p_switch is null or not (p_switch = any (a.off)))
  ) then
    return;
  end if;
  insert into private.alerts (user_id, company_id, kind, job_id, data, once_key, created_at)
  values (p_user_id, p_company_id, p_kind, p_job_id, jsonb_strip_nulls(p_data), p_once, p_now)
  on conflict (user_id, once_key) do nothing
  returning id into v_id;
  if v_id is not null then
    insert into private.push_queue (alert_id, device_id, next_at, expires_at)
    select v_id, d.id, p_now, p_now + p_keep from private.push_devices d where d.user_id = p_user_id;
  end if;
end;
$$;

-- What a notification says about a job. No price, no phone number.
create or replace function private.job_facts(p_job public.jobs)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'number', p_job.number,
    'customer', (select c.name from public.customers c where c.id = p_job.customer_id),
    'area', (select c.area from public.customers c where c.id = p_job.customer_id),
    'day', p_job.scheduled_on,
    'time', to_char(p_job.start_time, 'HH24:MI'),
    'who', (select s.name from public.staff s where s.id = p_job.technician_id)
  );
$$;

-- Asks the function "alerts" to send what is waiting. It is asked after the change is saved, never during it.
create or replace function private.wake_sender()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_setup private.push_setup%rowtype;
begin
  select * into v_setup from private.push_setup;
  if found then
    perform net.http_post(
      url := v_setup.url,
      headers := '{"content-type":"application/json"}'::jsonb,
      body := jsonb_build_object('action', 'run', 'key', v_setup.run_key),
      timeout_milliseconds := 5000
    );
  end if;
exception when others then
  null; -- the timer tries again within a minute
end;
$$;

-- Runs after every change of a job. Whatever happens in here, saving the job always works.
create or replace function private.jobs_note_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old    jsonb;
  v_job    public.jobs%rowtype := case when tg_op = 'DELETE' then old else new end;
  v_user   uuid := (select auth.uid());
  v_worker uuid;
begin
  if tg_op = 'UPDATE'
     and (new.technician_id, new.scheduled_on, new.start_time, new.status) is not distinct from (old.technician_id, old.scheduled_on, old.start_time, old.status) then
    return null;
  end if;
  -- Nobody in this company uses notifications yet.
  if not exists (select 1 from public.company_members m join private.alert_people a on a.user_id = m.user_id where m.company_id = v_job.company_id and m.turned_off_at is null) then
    return null;
  end if;
  if tg_op <> 'INSERT' then
    v_old := jsonb_build_object('technician_id', old.technician_id, 'scheduled_on', old.scheduled_on, 'start_time', old.start_time, 'status', old.status);
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status then
    select m.user_id into v_worker from public.company_members m
    where m.company_id = v_job.company_id and m.user_id = v_user and m.role = 'technician' and m.turned_off_at is null;
  end if;

  insert into private.job_changes as c (job_id, company_id, is_new, before, gone, changed_by, worker, changed_at)
  values (v_job.id, v_job.company_id, tg_op = 'INSERT', v_old, case when tg_op = 'DELETE' then private.job_facts(old) end, v_user, v_worker, clock_timestamp())
  on conflict (job_id) do update set
    gone = excluded.gone, changed_by = excluded.changed_by, worker = coalesce(excluded.worker, c.worker), changed_at = excluded.changed_at;
  if exists (select 1 from private.push_devices d join public.company_members m on m.user_id = d.user_id where m.company_id = v_job.company_id) then
    perform private.wake_sender();
  end if;
  return null;
exception when others then
  raise warning 'notification of a job: %', sqlerrm;
  return null;
end;
$$;
drop trigger if exists jobs_note_change on public.jobs;
create trigger jobs_note_change
  after insert or update or delete on public.jobs
  for each row execute function private.jobs_note_change();

-- Turns the changes that are quiet now into notifications.
create or replace function private.settle_job_changes(p_now timestamptz default clock_timestamp())
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_change private.job_changes%rowtype;
  v_member public.company_members%rowtype;
  v_job    public.jobs%rowtype;
  v_facts  jsonb;
  v_today  date;
  v_status text;
  v_was    uuid;   -- whose job it was
  v_is     uuid;   -- whose job it is now
  v_was_on date;
  v_soon   boolean;
begin
  for v_change in
    select * from private.job_changes c where c.changed_at <= p_now - interval '8 seconds'
    order by c.changed_at limit 200 for update skip locked
  loop
    begin
      v_today := (p_now at time zone (select c.timezone from public.companies c where c.id = v_change.company_id))::date;
      select * into v_job from public.jobs j where j.id = v_change.job_id;
      if found then
        v_facts := private.job_facts(v_job);
        v_status := v_job.status;
      else
        v_facts := v_change.gone;
        v_status := 'cancelled';
      end if;

      v_was := case when v_change.before->>'status' in ('scheduled','in_progress') then (v_change.before->>'technician_id')::uuid end;
      v_is := case when v_status in ('scheduled','in_progress') then v_job.technician_id end;
      v_was_on := (v_change.before->>'scheduled_on')::date;
      v_soon := v_job.scheduled_on is null or v_job.scheduled_on >= v_today; -- not for a day that is over

      -- The technician who has the job now.
      if v_is is not null and v_facts is not null then
        select * into v_member from public.company_members m where m.company_id = v_change.company_id and m.staff_id = v_is and m.turned_off_at is null;
        if found and v_member.user_id is distinct from v_change.changed_by and v_member.user_id is distinct from v_change.worker then
          if v_is is distinct from v_was then
            -- A finished job that the office opened again is not a new one.
            if v_soon and not coalesce(v_change.before->>'status' = 'completed' and (v_change.before->>'technician_id')::uuid = v_is, false) then
              perform private.add_alert(v_change.company_id, v_member.user_id, 'job_new', 'job_new', v_change.job_id, v_facts - 'who', null, interval '1 day', p_now);
            end if;
          elsif (v_change.before->>'scheduled_on')::date is distinct from v_job.scheduled_on
             or (v_change.before->>'start_time')::time is distinct from v_job.start_time then
            if v_soon or v_was_on >= v_today then
              perform private.add_alert(v_change.company_id, v_member.user_id, 'job_moved', 'job_moved', v_change.job_id, v_facts - 'who', null, interval '1 day', p_now);
            end if;
          end if;
        end if;
      end if;

      -- The technician who had it before, unless it was finished.
      if v_was is not null and v_was is distinct from v_is and v_status <> 'completed' and v_facts is not null
         and (v_was_on is null or v_was_on >= v_today) then
        select * into v_member from public.company_members m where m.company_id = v_change.company_id and m.staff_id = v_was and m.turned_off_at is null;
        if found and v_member.user_id is distinct from v_change.changed_by then
          perform private.add_alert(v_change.company_id, v_member.user_id, 'job_off', 'job_off', v_change.job_id,
            (v_facts - 'who') || jsonb_build_object('day', v_was_on, 'time', left(v_change.before->>'start_time', 5), 'cancelled', v_status = 'cancelled'),
            null, interval '1 day', p_now);
        end if;
      end if;

      -- The office.
      if v_facts is not null then
        for v_member in
          select * from public.company_members m
          where m.company_id = v_change.company_id and m.turned_off_at is null and private.member_can(m, 'jobs')
            and m.user_id is distinct from v_change.changed_by
        loop
          if v_change.worker is not null and v_status = 'completed' and coalesce(v_change.before->>'status', '') <> 'completed' then
            perform private.add_alert(v_change.company_id, v_member.user_id, 'job_done', 'job_done', v_change.job_id, v_facts, null, interval '12 hours', p_now);
          elsif v_change.worker is not null and v_status = 'in_progress' and coalesce(v_change.before->>'status', 'scheduled') = 'scheduled' then
            perform private.add_alert(v_change.company_id, v_member.user_id, 'job_started', 'job_started', v_change.job_id, v_facts, null, interval '12 hours', p_now);
          elsif v_change.is_new and v_status = 'scheduled' and v_job.technician_id is null and v_soon then
            perform private.add_alert(v_change.company_id, v_member.user_id, 'job_open', 'job_open', v_change.job_id, v_facts, null, interval '1 day', p_now);
          end if;
        end loop;
      end if;
    exception when others then
      raise warning 'notification of job %: %', v_change.job_id, sqlerrm;
    end;
    delete from private.job_changes c where c.job_id = v_change.job_id;
  end loop;
end;
$$;

-- What depends on the clock: the reminder before a job, a job that is late, and the morning summary.
create or replace function private.timed_alerts(p_now timestamptz)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row    record;
  v_member public.company_members%rowtype;
  v_facts  jsonb;
  v_day    jsonb;
  v_first  record;
begin
  -- 30 minutes before a job starts, unless the technician heard about this job a moment ago.
  for v_row in
    select j as job, m.user_id, j.scheduled_on + j.start_time as starts, p_now at time zone c.timezone as clock
    from public.companies c
    join public.company_members m on m.company_id = c.id and m.staff_id is not null and m.turned_off_at is null
    join private.alert_people a on a.user_id = m.user_id
    join public.jobs j on j.company_id = c.id and j.technician_id = m.staff_id and j.status = 'scheduled'
      and j.scheduled_on between (p_now at time zone c.timezone)::date and (p_now at time zone c.timezone)::date + 1
      and j.start_time is not null
    where p_now at time zone c.timezone >= j.scheduled_on + j.start_time - interval '30 minutes'
      and p_now at time zone c.timezone < j.scheduled_on + j.start_time
      and not exists (
        select 1 from private.alerts t
        where t.user_id = m.user_id and t.job_id = j.id and t.kind in ('job_new','job_moved') and t.created_at > p_now - interval '30 minutes')
  loop
    perform private.add_alert((v_row.job).company_id, v_row.user_id, 'soon', 'soon', (v_row.job).id, private.job_facts(v_row.job) - 'who',
      'soon ' || (v_row.job).id || ' ' || v_row.starts, v_row.starts - v_row.clock, p_now);
  end loop;

  -- 15 minutes after the start, and the technician has not pressed Start. Only for technicians who use the app.
  for v_row in
    select j as job, j.scheduled_on + j.start_time as starts, t.user_id as technician
    from public.companies c
    join public.jobs j on j.company_id = c.id and j.status = 'scheduled' and j.start_time is not null
      and j.scheduled_on between (p_now at time zone c.timezone)::date - 1 and (p_now at time zone c.timezone)::date
    join public.company_members t on t.company_id = c.id and t.staff_id = j.technician_id and t.role = 'technician' and t.turned_off_at is null
    join private.alert_people a on a.user_id = t.user_id
    where p_now at time zone c.timezone >= j.scheduled_on + j.start_time + interval '15 minutes'
      and p_now at time zone c.timezone < j.scheduled_on + j.start_time + interval '75 minutes'
  loop
    v_facts := private.job_facts(v_row.job);
    for v_member in
      select * from public.company_members m
      where m.company_id = (v_row.job).company_id and m.turned_off_at is null and private.member_can(m, 'jobs') and m.user_id <> v_row.technician
    loop
      perform private.add_alert((v_row.job).company_id, v_member.user_id, 'job_late', 'job_late', (v_row.job).id, v_facts,
        'late ' || (v_row.job).id || ' ' || v_row.starts, interval '1 hour', p_now);
    end loop;
  end loop;

  -- Every morning at the hour the person chose. Nothing to say: no notification.
  for v_row in
    select m as member, a.off, (p_now at time zone c.timezone)::date as today
    from private.alert_people a
    join public.company_members m on m.user_id = a.user_id and m.turned_off_at is null
    join public.companies c on c.id = m.company_id
    where p_now at time zone c.timezone >= (p_now at time zone c.timezone)::date + make_interval(hours => a.morning_at)
      and p_now at time zone c.timezone < (p_now at time zone c.timezone)::date + make_interval(hours => a.morning_at + 2)
      -- Someone who opens the app for the first time at 7:30 doesn't get the summary of 7:00.
      and a.created_at at time zone c.timezone < (p_now at time zone c.timezone)::date + make_interval(hours => a.morning_at)
      and not exists (select 1 from private.alerts t where t.user_id = a.user_id and t.once_key = 'day ' || (p_now at time zone c.timezone)::date)
  loop
    v_member := v_row.member;
    v_day := '{}'::jsonb;
    if v_member.role = 'technician' then
      if not ('day_jobs' = any (v_row.off)) and v_member.staff_id is not null then
        select count(*) as jobs into v_first from public.jobs j
        where j.company_id = v_member.company_id and j.technician_id = v_member.staff_id and j.scheduled_on = v_row.today and j.status in ('scheduled','in_progress');
        if v_first.jobs > 0 then
          v_day := jsonb_build_object('jobs', v_first.jobs);
          -- The first one with a time.
          select v_day || (private.job_facts(j) - 'who' - 'number' - 'day') into v_day from public.jobs j
          where j.company_id = v_member.company_id and j.technician_id = v_member.staff_id and j.scheduled_on = v_row.today and j.status in ('scheduled','in_progress')
          order by j.start_time nulls last, j.number limit 1;
        end if;
      end if;
    else
      if not ('day_jobs' = any (v_row.off)) and private.member_can(v_member, 'jobs') then
        select jsonb_build_object('jobs', count(*), 'open', count(*) filter (where j.technician_id is null)) into v_day from public.jobs j
        where j.company_id = v_member.company_id and j.scheduled_on = v_row.today and j.status in ('scheduled','in_progress');
      end if;
      if not ('day_leads' = any (v_row.off)) and private.member_can(v_member, 'leads') then
        select v_day || jsonb_build_object('leads', count(*)) into v_day from public.leads l
        where l.company_id = v_member.company_id and l.follow_up_on <= v_row.today and l.stage in ('new','contacted','quote_sent');
      end if;
      if not ('day_invoices' = any (v_row.off)) and private.member_can(v_member, 'invoices') then
        select v_day || jsonb_build_object('invoices', count(*)) into v_day from public.invoices i
        where i.company_id = v_member.company_id and i.status = 'issued' and i.due_on < v_row.today and i.total > i.paid_amount;
      end if;
      if not ('day_parts' = any (v_row.off)) and private.member_can(v_member, 'parts') then
        select v_day || jsonb_build_object('parts', count(*)) into v_day
        from public.parts p cross join lateral private.part_stock(p.id) s
        where p.company_id = v_member.company_id and p.active and p.track_stock
          and (s.moved - s.done_qty - s.sold_qty <= 0 or s.moved - s.done_qty - s.sold_qty <= p.low_at);
      end if;
    end if;
    -- Leave out what is zero.
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_day from jsonb_each(v_day) e where e.value <> '0'::jsonb;
    if v_day <> '{}'::jsonb then
      perform private.add_alert(v_member.company_id, v_member.user_id, null, case when v_member.role = 'technician' then 'my_day' else 'day' end, null, v_day || jsonb_build_object('day', v_row.today), 'day ' || v_row.today, interval '4 hours', p_now);
    end if;
  end loop;
end;
$$;

-- The timer runs this once a minute. One part that fails never stops the others.
create or replace function private.alerts_tick(p_now timestamptz default clock_timestamp())
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    perform private.settle_job_changes(p_now);
  exception when others then
    raise warning 'notifications, changes: %', sqlerrm;
  end;
  begin
    perform private.timed_alerts(p_now);
  exception when others then
    raise warning 'notifications, clock: %', sqlerrm;
  end;
  if exists (select 1 from private.push_queue q where q.next_at <= p_now) then
    perform private.wake_sender();
  end if;
  -- Once a day: tidy up.
  if extract(hour from p_now) = 1 and extract(minute from p_now) = 7 then
    begin
      delete from private.alerts a where a.created_at < p_now - interval '60 days';
      delete from private.push_devices d where d.seen_at < p_now - interval '180 days';
    exception when others then
      raise warning 'notifications, tidying up: %', sqlerrm;
    end;
    begin
      execute 'delete from cron.job_run_details where end_time < now() - interval ''3 days''';
    exception when others then
      null;
    end;
  end if;
end;
$$;

-- ---------- For the app ----------
create or replace function private.alert_member(p_company_id uuid)
returns public.company_members
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me public.company_members%rowtype;
begin
  select * into v_me from public.company_members m
  where m.company_id = p_company_id and m.user_id = (select auth.uid()) and m.turned_off_at is null;
  if not found then
    raise exception 'not_allowed';
  end if;
  return v_me;
end;
$$;

-- The list under the bell, the switches, and whether this phone is on. p_endpoint: this phone, if it ever asked.
create or replace function public.my_alerts(p_company_id uuid, p_endpoint text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me public.company_members%rowtype := private.alert_member(p_company_id);
begin
  insert into private.alert_people (user_id) values (v_me.user_id) on conflict (user_id) do nothing;
  perform private.settle_job_changes();
  return (
    select jsonb_build_object(
      'off', to_jsonb(p.off), 'morning_at', p.morning_at,
      'key', (select s.public_key from private.push_setup s),
      'device', p_endpoint is not null and exists (select 1 from private.push_devices d where d.endpoint = p_endpoint and d.user_id = v_me.user_id),
      'devices', (select count(*) from private.push_devices d where d.user_id = v_me.user_id),
      'unread', (select count(*) from private.alerts a where a.user_id = v_me.user_id and a.company_id = p_company_id and a.kind <> 'test' and a.read_at is null),
      'alerts', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'job_id', x.job_id, 'data', x.data, 'at', x.created_at, 'read', x.read_at is not null) order by x.id desc)
        from (
          select * from private.alerts a where a.user_id = v_me.user_id and a.company_id = p_company_id and a.kind <> 'test' order by a.id desc limit 60
        ) x), '[]'::jsonb)
    )
    from private.alert_people p where p.user_id = v_me.user_id
  );
end;
$$;

-- The person opened the list: everything up to this one has been seen.
create or replace function public.alerts_seen(p_company_id uuid, p_up_to bigint)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me public.company_members%rowtype := private.alert_member(p_company_id);
begin
  update private.alerts a set read_at = now() where a.user_id = v_me.user_id and a.company_id = p_company_id and a.id <= p_up_to and a.read_at is null;
end;
$$;

-- The switches. p_off: the ones that are off. Leave one of the two out (null) to keep it as it is.
create or replace function public.alerts_save(p_company_id uuid, p_off text[] default null, p_morning_at integer default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me public.company_members%rowtype := private.alert_member(p_company_id);
begin
  if not (coalesce(p_off, '{}') <@ array['job_new','job_moved','job_off','soon','job_started','job_done','job_late','job_open','day_jobs','day_leads','day_invoices','day_parts'])
     or p_morning_at not between 4 and 12 then
    raise exception 'not_allowed';
  end if;
  insert into private.alert_people as a (user_id, off, morning_at) values (v_me.user_id, coalesce(p_off, '{}'), coalesce(p_morning_at, 7))
  on conflict (user_id) do update set off = coalesce(p_off, a.off), morning_at = coalesce(p_morning_at, a.morning_at);
end;
$$;

-- "Turn on notifications" on this phone or computer. The app also calls it when it opens, to keep the language right.
create or replace function public.push_on(p_company_id uuid, p_endpoint text, p_p256dh text, p_auth text, p_app text, p_lang text default 'en')
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me      public.company_members%rowtype := private.alert_member(p_company_id);
  v_session uuid;
begin
  -- Only the servers of Apple, Google, Mozilla and Microsoft, so this can't be used to call any other address.
  if p_endpoint is null or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)(:443)?/'
     or p_app is null or char_length(p_app) > 200 or p_app !~ '^https?://[a-z0-9.-]+(:[0-9]+)?$'
     or p_p256dh is null or p_auth is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}=*$' or p_auth !~ '^[A-Za-z0-9_-]{16,32}=*$' then
    raise exception 'not_allowed';
  end if;
  begin
    v_session := (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'session_id')::uuid;
  exception when others then
    v_session := null;
  end;
  insert into private.alert_people (user_id) values (v_me.user_id) on conflict (user_id) do nothing;
  insert into private.push_devices as d (user_id, endpoint, p256dh, auth, lang, app, session_id)
  values (v_me.user_id, p_endpoint, p_p256dh, p_auth, case when p_lang = 'ar' then 'ar' else 'en' end, p_app, v_session)
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, app = excluded.app, session_id = excluded.session_id, seen_at = now();
  -- What was waiting for the person who used this phone before is not for this one.
  delete from private.push_queue q using private.push_devices d, private.alerts a
  where d.endpoint = p_endpoint and q.device_id = d.id and a.id = q.alert_id and a.user_id <> v_me.user_id;
  -- Ten devices are enough for anyone: the ones not used for the longest time go.
  delete from private.push_devices d where d.id in (
    select x.id from private.push_devices x where x.user_id = v_me.user_id order by x.seen_at desc, x.id offset 10
  );
end;
$$;

-- Off on this phone, also when someone signs out.
create or replace function public.push_off(p_endpoint text)
returns void
language sql security definer
set search_path = ''
as $$
  delete from private.push_devices d where d.endpoint = p_endpoint and d.user_id = (select auth.uid());
$$;

-- "Send a test" to this phone.
create or replace function public.push_test(p_company_id uuid, p_endpoint text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me     public.company_members%rowtype := private.alert_member(p_company_id);
  v_device uuid;
  v_alert  bigint;
begin
  select d.id into v_device from private.push_devices d where d.endpoint = p_endpoint and d.user_id = v_me.user_id for update;
  if not found then
    raise exception 'device_off';
  end if;
  if exists (select 1 from private.alerts a where a.user_id = v_me.user_id and a.kind = 'test' and a.created_at > now() - interval '5 seconds') then
    return; -- pressed twice
  end if;
  delete from private.alerts a where a.user_id = v_me.user_id and a.kind = 'test';
  insert into private.alerts (user_id, company_id, kind, read_at) values (v_me.user_id, p_company_id, 'test', now()) returning id into v_alert;
  insert into private.push_queue (alert_id, device_id, expires_at) values (v_alert, v_device, now() + interval '5 minutes');
  perform private.wake_sender();
end;
$$;

-- ---------- For the function "alerts" only ----------
-- The keys that sign the notifications. Made once, the first time the function runs, and then always the same:
-- with other keys, every phone would have to turn notifications on again.
create or replace function public.push_keys(p_public_key text default null, p_private_key text default null, p_url text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_public_key is not null and p_private_key is not null and p_url is not null then
    insert into private.push_setup (public_key, private_key, run_key, url)
    values (p_public_key, p_private_key, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), p_url)
    on conflict (only_one) do nothing;
  end if;
  if p_url is not null then
    update private.push_setup s set url = p_url where s.url <> p_url;
  end if;
  return (select jsonb_build_object('public_key', s.public_key, 'private_key', s.private_key, 'run_key', s.run_key) from private.push_setup s);
end;
$$;

-- Is this sign-in still there? Someone who signed out gets nothing any more, also when the phone had no internet then.
create or replace function private.session_alive(p_session_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return p_session_id is null or exists (select 1 from auth.sessions s where s.id = p_session_id);
exception when others then
  return true;
end;
$$;

-- What has to be sent now. Whoever takes something has two minutes for it, so nothing is sent twice.
-- wait: in how many milliseconds there may be more, or null.
create or replace function public.push_take(p_limit integer default 40)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_now   timestamptz := clock_timestamp();
  v_items jsonb;
  v_next  timestamptz;
begin
  perform private.settle_job_changes(v_now);
  delete from private.push_devices d
  where d.id in (select q.device_id from private.push_queue q where q.next_at <= v_now)
    and (not private.session_alive(d.session_id)
      or not exists (select 1 from public.company_members m where m.user_id = d.user_id and m.turned_off_at is null));
  delete from private.push_queue q where q.expires_at <= v_now or q.tries >= 6;
  with mine as (
    select q.id from private.push_queue q where q.next_at <= v_now order by q.id limit least(greatest(p_limit, 1), 100) for update skip locked
  ), taken as (
    update private.push_queue q set tries = q.tries + 1, next_at = v_now + interval '2 minutes' from mine where q.id = mine.id
    returning q.*
  )
  select jsonb_agg(jsonb_build_object(
    'id', t.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'lang', d.lang, 'app', d.app,
    'ttl', greatest(60, floor(extract(epoch from t.expires_at - v_now)))::integer,
    'kind', a.kind, 'job_id', a.job_id, 'data', a.data,
    'role', (select m.role from public.company_members m where m.user_id = a.user_id and m.company_id = a.company_id),
    'unread', (select count(*) from private.alerts u where u.user_id = a.user_id and u.company_id = a.company_id and u.kind <> 'test' and u.read_at is null)
  ) order by t.id) into v_items
  from taken t join private.push_devices d on d.id = t.device_id join private.alerts a on a.id = t.alert_id;

  select min(c.changed_at) + interval '8 seconds' into v_next from private.job_changes c where c.changed_at > v_now - interval '1 minute';
  return jsonb_build_object(
    'items', coalesce(v_items, '[]'::jsonb),
    'wait', case when v_next is not null then greatest(200, ceil(extract(epoch from v_next - v_now) * 1000) + 100)::integer end
  );
end;
$$;

-- How it went. p_results: [{ id, sent: true } | { id, gone: true } | { id, problem: "..." }]
create or replace function public.push_done(p_results jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select q.id, q.device_id, q.tries, coalesce((x->>'sent')::boolean, false) as sent, coalesce((x->>'gone')::boolean, false) as gone, left(x->>'problem', 300) as problem
    from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) x join private.push_queue q on q.id = (x->>'id')::bigint
  loop
    if r.gone then
      -- The person removed the app or took the permission away.
      delete from private.push_devices d where d.id = r.device_id;
    elsif r.sent then
      delete from private.push_queue q where q.id = r.id;
      update private.push_devices d set sent_at = now(), problem = null where d.id = r.device_id;
    else
      update private.push_queue q set next_at = clock_timestamp() + (array[1, 3, 10, 30, 60])[least(r.tries, 5)] * interval '1 minute' where q.id = r.id;
      update private.push_devices d set problem = r.problem where d.id = r.device_id;
    end if;
  end loop;
end;
$$;

-- ---------- Who may use what ----------
do $$
declare
  f regprocedure;
begin
  -- Only used inside the database.
  foreach f in array array[
    'private.me_technician()', 'private.today_in(uuid)', 'private.visit_open(public.jobs)',
    'private.member_can(public.company_members, text)', 'private.add_alert(uuid, uuid, text, text, uuid, jsonb, text, interval, timestamptz)',
    'private.job_facts(public.jobs)', 'private.wake_sender()', 'private.jobs_note_change()', 'private.settle_job_changes(timestamptz)',
    'private.timed_alerts(timestamptz)', 'private.alerts_tick(timestamptz)', 'private.alert_member(uuid)', 'private.session_alive(uuid)',
    'private.job_photo_ok(text, text)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- The rules of the photo files ask this one.
  grant execute on function private.job_photo_ok(text, text) to authenticated;

  -- For the app, signed in.
  foreach f in array array[
    'public.my_alerts(uuid, text)', 'public.alerts_seen(uuid, bigint)', 'public.alerts_save(uuid, text[], integer)',
    'public.push_on(uuid, text, text, text, text, text)', 'public.push_off(text)', 'public.push_test(uuid, text)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;

  -- Only for the Edge Function, which has the secret key.
  foreach f in array array['public.push_keys(text, text, text)', 'public.push_take(integer)', 'public.push_done(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- ---------- The timer: once a minute ----------
do $$
begin
  perform cron.schedule('coolvane-alerts', '* * * * *', 'select private.alerts_tick()');
exception when others then
  raise notice 'timer: %', sqlerrm;
end;
$$;

-- Tell the API about the changes straight away.
notify pgrst, 'reload schema';

-- ---------- Did everything work? ----------
create or replace function private.alerts_check()
returns table (what text, status text)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_timer boolean := false;
begin
  what := '1. Technician view and notifications'; status := 'ready'; return next;
  begin
    execute $q$select exists (select 1 from cron.job where jobname = 'coolvane-alerts' and active)$q$ into v_timer;
  exception when others then
    v_timer := false;
  end;
  what := '2. Timer (once a minute)';
  status := case when v_timer then 'ready' else 'NOT READY: Database > Extensions > switch on pg_cron, then run this file again' end; return next;
  what := '3. Sending to phones (pg_net)';
  status := case when exists (select 1 from pg_catalog.pg_extension e where e.extname = 'pg_net') then 'ready' else 'NOT READY: Database > Extensions > switch on pg_net, then run this file again' end; return next;
  what := '4. Function "alerts"';
  status := case when exists (select 1 from private.push_setup) then 'ready' else 'after the next step: add the function, then open the app once' end; return next;
  what := '5. Phones with notifications on';
  status := (select count(*)::text from private.push_devices); return next;
end;
$$;
revoke all on function private.alerts_check() from public, anon, authenticated;
select * from private.alerts_check();
