-- =====================================================================
-- HVAC app: Customers and Jobs
-- Run AFTER 05_custom_options.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- Who can do what:
-- * Everyone in the company can see customers and jobs (technicians need the address).
-- * Owner, admin and office staff can add and edit them.
-- * Only the owner or an admin can delete. A customer with jobs cannot be deleted.
--
-- Money: a job has the customer charge and its parts. Parts cost is added up by the
-- database itself, so job profit (charge - parts) is always right.
-- =====================================================================

-- Digits after the point for a currency (the same list the app uses).
create or replace function private.currency_decimals(p_currency text)
returns integer
language sql immutable
set search_path = ''
as $$
  select case
    when p_currency in ('KWD','BHD','OMR','JOD','LYD','TND') then 3
    when p_currency in ('IQD','LBP','SYP','YER') then 0
    else 2
  end;
$$;
grant execute on function private.currency_decimals(text) to authenticated;

-- ---------- Customers ----------
create table if not exists public.customers (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 120),
  phone         text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_country text check (phone_country is null or phone_country ~ '^[A-Z]{2}$'),
  area          text check (area is null or char_length(area) <= 120),
  address       text check (address is null or char_length(address) <= 500),
  notes         text check (notes is null or char_length(notes) <= 2000),
  lead_id       uuid references public.leads(id) on delete set null,
  created_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists customers_company_name_idx  on public.customers (company_id, name);
create index if not exists customers_company_phone_idx on public.customers (company_id, phone) where phone is not null;

create or replace function private.customers_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.area := nullif(btrim(coalesce(new.area, '')), '');
  new.address := nullif(btrim(coalesce(new.address, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    new.company_id := old.company_id;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  if new.lead_id is not null and not exists (
    select 1 from public.leads l where l.id = new.lead_id and l.company_id = new.company_id
  ) then
    new.lead_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists customers_before_write on public.customers;
create trigger customers_before_write
  before insert or update on public.customers
  for each row execute function private.customers_before_write();

-- The lead a customer came from (set when a won lead becomes a job).
alter table public.leads add column if not exists customer_id uuid references public.customers(id) on delete set null;

-- ---------- Jobs ----------
create table if not exists public.jobs (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  number       integer not null default 0,
  customer_id  uuid not null references public.customers(id) on delete restrict,
  lead_id      uuid references public.leads(id) on delete set null,
  -- Where the work came from (same list as lead sources), so reports by source also count
  -- customers who were never added as a lead. Built-in key or your own source / service (checked below).
  source       text check (source is null or char_length(source) <= 40),
  service      text check (service is null or char_length(service) <= 40),
  description  text check (description is null or char_length(description) <= 2000),
  status       text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','cancelled')),
  -- Calendar days in the company's own time zone.
  scheduled_on date,
  done_on      date,
  -- Money in the company currency.
  charge       numeric(14,3) not null default 0 check (charge >= 0),
  parts_cost   numeric(14,3) not null default 0 check (parts_cost >= 0),
  notes        text check (notes is null or char_length(notes) <= 2000),
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, number)
);
create index if not exists jobs_company_status_idx    on public.jobs (company_id, status);
create index if not exists jobs_company_scheduled_idx on public.jobs (company_id, scheduled_on);
create index if not exists jobs_company_done_idx      on public.jobs (company_id, done_on) where done_on is not null;
create index if not exists jobs_customer_idx          on public.jobs (customer_id);
create index if not exists jobs_lead_idx              on public.jobs (lead_id) where lead_id is not null;

-- Job numbers never repeat, even after a job is deleted: each company has its own counter.
create table if not exists private.job_counters (
  company_id  uuid primary key references public.companies(id) on delete cascade,
  last_number integer not null default 0
);
revoke all on private.job_counters from public, anon, authenticated;

create or replace function private.next_job_number(p_company_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  if not private.has_role(p_company_id, array['owner','admin','office']) then
    raise exception 'not_allowed';
  end if;
  insert into private.job_counters (company_id, last_number)
  values (p_company_id, coalesce((select max(j.number) from public.jobs j where j.company_id = p_company_id), 0) + 1)
  on conflict (company_id) do update set last_number = private.job_counters.last_number + 1
  returning last_number into v_number;
  return v_number;
end;
$$;
revoke all on function private.next_job_number(uuid) from public, anon;
grant execute on function private.next_job_number(uuid) to authenticated;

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

-- ---------- Parts used on a job ----------
create table if not exists public.job_parts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  quantity    numeric(10,2) not null default 1 check (quantity > 0),
  unit_cost   numeric(14,3) not null default 0 check (unit_cost >= 0),
  total_cost  numeric(14,3) not null default 0,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists job_parts_job_idx on public.job_parts (job_id, position);

create or replace function private.job_parts_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_currency text;
begin
  select j.company_id, c.currency into new.company_id, v_currency
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = new.job_id;
  if new.company_id is null then
    raise exception 'job_not_found';
  end if;
  new.name := btrim(new.name);
  -- Line total, rounded to the currency's decimals (the same rule the app uses).
  new.total_cost := round(new.quantity * new.unit_cost, private.currency_decimals(v_currency));
  return new;
end;
$$;

-- After parts change, touch the job so its parts cost is added up again.
create or replace function private.job_parts_after_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    update public.jobs set updated_at = now() where id = old.job_id;
  end if;
  if tg_op in ('INSERT','UPDATE') and (tg_op = 'INSERT' or new.job_id is distinct from old.job_id) then
    update public.jobs set updated_at = now() where id = new.job_id;
  end if;
  return null;
end;
$$;

drop trigger if exists jobs_before_write on public.jobs;
create trigger jobs_before_write
  before insert or update on public.jobs
  for each row execute function private.jobs_before_write();

drop trigger if exists job_parts_before_write on public.job_parts;
create trigger job_parts_before_write
  before insert or update on public.job_parts
  for each row execute function private.job_parts_before_write();

drop trigger if exists job_parts_after_write on public.job_parts;
create trigger job_parts_after_write
  after insert or update or delete on public.job_parts
  for each row execute function private.job_parts_after_write();

-- ---------- Row Level Security ----------
alter table public.customers enable row level security;
alter table public.jobs      enable row level security;
alter table public.job_parts enable row level security;

drop policy if exists "members can read customers" on public.customers;
create policy "members can read customers" on public.customers for select to authenticated
  using ((select private.is_member(company_id)));
drop policy if exists "office can add customers" on public.customers;
create policy "office can add customers" on public.customers for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can edit customers" on public.customers;
create policy "office can edit customers" on public.customers for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "owner or admin can delete customers" on public.customers;
create policy "owner or admin can delete customers" on public.customers for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

drop policy if exists "members can read jobs" on public.jobs;
create policy "members can read jobs" on public.jobs for select to authenticated
  using ((select private.is_member(company_id)));
drop policy if exists "office can add jobs" on public.jobs;
create policy "office can add jobs" on public.jobs for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can edit jobs" on public.jobs;
create policy "office can edit jobs" on public.jobs for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "owner or admin can delete jobs" on public.jobs;
create policy "owner or admin can delete jobs" on public.jobs for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

drop policy if exists "members can read job parts" on public.job_parts;
create policy "members can read job parts" on public.job_parts for select to authenticated
  using ((select private.is_member(company_id)));
drop policy if exists "office can add job parts" on public.job_parts;
create policy "office can add job parts" on public.job_parts for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can edit job parts" on public.job_parts;
create policy "office can edit job parts" on public.job_parts for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can delete job parts" on public.job_parts;
create policy "office can delete job parts" on public.job_parts for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));

revoke all on public.customers from anon, authenticated;
revoke all on public.jobs      from anon, authenticated;
revoke all on public.job_parts from anon, authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.jobs      to authenticated;
grant select, insert, update, delete on public.job_parts to authenticated;

-- ---------- Save a job in one step ----------
-- Creates the customer (if new), the job and its parts together: either all of it is
-- saved or nothing is. Runs with the caller's own permissions (security rules apply).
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
    insert into public.jobs (company_id, customer_id, lead_id, source, service, description, status, scheduled_on, done_on, charge, notes)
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
      p_job->>'notes'
    )
    returning id into v_job;
  else
    update public.jobs set
      customer_id  = v_customer,
      source       = nullif(p_job->>'source', ''),
      service      = nullif(p_job->>'service', ''),
      description  = p_job->>'description',
      status       = coalesce(nullif(p_job->>'status', ''), status),
      scheduled_on = nullif(p_job->>'scheduled_on', '')::date,
      done_on      = nullif(p_job->>'done_on', '')::date,
      charge       = coalesce(nullif(p_job->>'charge', '')::numeric, 0),
      notes        = p_job->>'notes'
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
