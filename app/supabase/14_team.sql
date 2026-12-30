-- =====================================================================
-- HVAC app: Team logins and roles
-- Run AFTER 13_expenses.sql, and BEFORE you add the new app files.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything. The app you have now keeps working after it.
--
-- What it adds:
-- 1) A login for each person in your team, with a role: admin, office staff or technician.
--    You invite someone with a private link. It works once, for one person, for 7 days.
-- 2) Switches for each person on top of the role: which sections an office person can open,
--    and hiding the customers' phone numbers from a technician.
-- 3) Access that can be turned off at once. Everything the person added stays.
-- 4) "Added by" on records, and a check that stops two people from saving over each other.
--
-- Who can see what (the database decides this, not only the app):
-- * Owner and admins: everything. Nobody can change or remove the owner, and only the owner
--   can make someone an admin.
-- * Office staff: the sections that are switched on for them. Normally Leads, Customers,
--   Jobs and calendar, Parts, Invoices and Expenses. Salaries and Reports only when switched on.
-- * Technicians: nothing from the tables. They get their own jobs from the function my_jobs,
--   which never returns a price, a cost or another person's job.
-- * Deleting, settings and the team: only the owner and admins.
-- =====================================================================

-- ---------- What is kept about each team member ----------
alter table public.company_members
  -- The person in the staff list this login belongs to. A technician gets the jobs of that person.
  add column if not exists staff_id      uuid references public.staff(id) on delete set null,
  -- Office staff: the sections they can open. Empty (null) = the normal ones, see standard_sections().
  add column if not exists sections      text[],
  -- Technicians: don't show the customer's phone number.
  add column if not exists hide_phones   boolean not null default false,
  -- Filled in when the access was turned off. Every security rule below looks at this first.
  add column if not exists turned_off_at timestamptz,
  add column if not exists turned_off_by uuid references auth.users(id) on delete set null,
  -- Lets a change notice that someone else changed the same person first.
  add column if not exists updated_at    timestamptz not null default now();

alter table public.company_members drop constraint if exists company_members_sections_ok;
alter table public.company_members add constraint company_members_sections_ok
  check (sections is null or sections <@ array['leads','customers','jobs','parts','invoices','expenses','payroll','reports']);

-- One person in the staff list has one login that works.
create unique index if not exists company_members_staff_key
  on public.company_members (staff_id) where staff_id is not null and turned_off_at is null;

-- ---------- Questions the security rules ask ----------
-- What office staff can open when nothing else was chosen for them.
create or replace function private.standard_sections()
returns text[]
language sql immutable
set search_path = ''
as $$
  select array['leads','customers','jobs','parts','invoices','expenses'];
$$;

-- The same two as before, but someone whose access was turned off is no longer a member.
create or replace function private.is_member(p_company_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id and m.user_id = (select auth.uid()) and m.turned_off_at is null
  );
$$;

create or replace function private.has_role(p_company_id uuid, p_roles text[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
      and m.turned_off_at is null
  );
$$;

-- Can the signed-in person open one of these sections of this company?
-- The owner and admins can open everything, technicians no section at all.
create or replace function private.can(p_company_id uuid, variadic p_sections text[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.turned_off_at is null
      and (m.role in ('owner','admin') or (m.role = 'office' and coalesce(m.sections, private.standard_sections()) && p_sections))
  );
$$;

-- The same question the other way around: which companies? The rules on the tables use this one,
-- because the database then asks it once for a whole list instead of once for every row.
create or replace function private.companies_with(variadic p_sections text[])
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.company_id), '{}'::uuid[])
  from public.company_members m
  where m.user_id = (select auth.uid())
    and m.turned_off_at is null
    and (m.role in ('owner','admin') or (m.role = 'office' and coalesce(m.sections, private.standard_sections()) && p_sections));
$$;

-- The company the person works in, whatever the role.
create or replace function private.my_companies()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.company_id), '{}'::uuid[])
  from public.company_members m
  where m.user_id = (select auth.uid()) and m.turned_off_at is null;
$$;

revoke all on function private.standard_sections()            from public, anon;
revoke all on function private.is_member(uuid)                from public, anon;
revoke all on function private.has_role(uuid, text[])         from public, anon;
revoke all on function private.can(uuid, text[])              from public, anon;
revoke all on function private.companies_with(text[])         from public, anon;
revoke all on function private.my_companies()                 from public, anon;
grant execute on function private.is_member(uuid)             to authenticated;
grant execute on function private.has_role(uuid, text[])      to authenticated;
grant execute on function private.can(uuid, text[])           to authenticated;
grant execute on function private.companies_with(text[])      to authenticated;
grant execute on function private.my_companies()              to authenticated;
-- Checks the source and the service of a lead or a job, with the rights of the person who saves it.
grant execute on function private.option_ok(uuid, text, text)  to authenticated;

-- ---------- Who can read and change each table ----------
-- "Reports" can read every table, because a report is worked out from all of them. It changes nothing.

-- Your company and your own membership. The rest of the team is only for the owner and admins.
drop policy if exists "members can read their company" on public.companies;
create policy "members can read their company"
  on public.companies for select to authenticated
  using (id = any ((select private.my_companies())::uuid[]));

drop policy if exists "members can see their team" on public.company_members;
drop policy if exists "see yourself, owner and admins see the team" on public.company_members;
create policy "see yourself, owner and admins see the team"
  on public.company_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role(company_id, array['owner','admin'])));

-- Leads
drop policy if exists "sales team can read leads" on public.leads;
create policy "sales team can read leads" on public.leads for select to authenticated
  using (company_id = any ((select private.companies_with('leads','reports'))::uuid[]));
drop policy if exists "sales team can add leads" on public.leads;
create policy "sales team can add leads" on public.leads for insert to authenticated
  with check (company_id = any ((select private.companies_with('leads'))::uuid[]));
drop policy if exists "sales team can edit leads" on public.leads;
create policy "sales team can edit leads" on public.leads for update to authenticated
  using (company_id = any ((select private.companies_with('leads'))::uuid[]))
  with check (company_id = any ((select private.companies_with('leads'))::uuid[]));

-- Customers. Someone with Jobs or Invoices always has Customers too (see clean_sections).
drop policy if exists "members can read customers" on public.customers;
drop policy if exists "office can read customers" on public.customers;
create policy "office can read customers" on public.customers for select to authenticated
  using (company_id = any ((select private.companies_with('customers','reports'))::uuid[]));
drop policy if exists "office can add customers" on public.customers;
create policy "office can add customers" on public.customers for insert to authenticated
  with check (company_id = any ((select private.companies_with('customers'))::uuid[]));
drop policy if exists "office can edit customers" on public.customers;
create policy "office can edit customers" on public.customers for update to authenticated
  using (company_id = any ((select private.companies_with('customers'))::uuid[]))
  with check (company_id = any ((select private.companies_with('customers'))::uuid[]));

-- Jobs and their parts. Someone with only Invoices sees the Done jobs, because those are what they bill.
drop policy if exists "members can read jobs" on public.jobs;
drop policy if exists "office can read jobs" on public.jobs;
create policy "office can read jobs" on public.jobs for select to authenticated
  using (
    company_id = any ((select private.companies_with('jobs','reports'))::uuid[])
    or (was_done and company_id = any ((select private.companies_with('invoices'))::uuid[]))
  );
drop policy if exists "office can add jobs" on public.jobs;
create policy "office can add jobs" on public.jobs for insert to authenticated
  with check (company_id = any ((select private.companies_with('jobs'))::uuid[]));
drop policy if exists "office can edit jobs" on public.jobs;
create policy "office can edit jobs" on public.jobs for update to authenticated
  using (company_id = any ((select private.companies_with('jobs'))::uuid[]))
  with check (company_id = any ((select private.companies_with('jobs'))::uuid[]));

drop policy if exists "members can read job parts" on public.job_parts;
drop policy if exists "office can read job parts" on public.job_parts;
create policy "office can read job parts" on public.job_parts for select to authenticated
  using (company_id = any ((select private.companies_with('jobs','invoices','reports'))::uuid[]));
drop policy if exists "office can add job parts" on public.job_parts;
create policy "office can add job parts" on public.job_parts for insert to authenticated
  with check (company_id = any ((select private.companies_with('jobs'))::uuid[]));
drop policy if exists "office can edit job parts" on public.job_parts;
create policy "office can edit job parts" on public.job_parts for update to authenticated
  using (company_id = any ((select private.companies_with('jobs'))::uuid[]))
  with check (company_id = any ((select private.companies_with('jobs'))::uuid[]));
drop policy if exists "office can delete job parts" on public.job_parts;
create policy "office can delete job parts" on public.job_parts for delete to authenticated
  using (company_id = any ((select private.companies_with('jobs'))::uuid[]));

-- Parts. The job form and the invoice form pick from the list, so Jobs and Invoices can read it.
-- Adding, editing and stock need Parts itself.
drop policy if exists "office can read parts" on public.parts;
create policy "office can read parts" on public.parts for select to authenticated
  using (company_id = any ((select private.companies_with('parts','jobs','invoices','reports'))::uuid[]));
drop policy if exists "office can add parts" on public.parts;
create policy "office can add parts" on public.parts for insert to authenticated
  with check (company_id = any ((select private.companies_with('parts'))::uuid[]));
drop policy if exists "office can edit parts" on public.parts;
create policy "office can edit parts" on public.parts for update to authenticated
  using (company_id = any ((select private.companies_with('parts'))::uuid[]))
  with check (company_id = any ((select private.companies_with('parts'))::uuid[]));

drop policy if exists "office can read stock" on public.part_moves;
create policy "office can read stock" on public.part_moves for select to authenticated
  using (company_id = any ((select private.companies_with('parts','reports'))::uuid[]));
drop policy if exists "office can add stock" on public.part_moves;
create policy "office can add stock" on public.part_moves for insert to authenticated
  with check (company_id = any ((select private.companies_with('parts'))::uuid[]));

-- Invoices and payments (written by save_invoice and void_invoice, except a payment)
drop policy if exists "office can read invoices" on public.invoices;
create policy "office can read invoices" on public.invoices for select to authenticated
  using (company_id = any ((select private.companies_with('invoices','reports'))::uuid[]));
drop policy if exists "office can read invoice lines" on public.invoice_lines;
create policy "office can read invoice lines" on public.invoice_lines for select to authenticated
  using (company_id = any ((select private.companies_with('invoices','reports'))::uuid[]));
drop policy if exists "office can read payments" on public.invoice_payments;
create policy "office can read payments" on public.invoice_payments for select to authenticated
  using (company_id = any ((select private.companies_with('invoices','reports'))::uuid[]));
drop policy if exists "office can add payments" on public.invoice_payments;
create policy "office can add payments" on public.invoice_payments for insert to authenticated
  with check (company_id = any ((select private.companies_with('invoices'))::uuid[]));

-- Expenses
drop policy if exists "office can read expenses" on public.expenses;
create policy "office can read expenses" on public.expenses for select to authenticated
  using (company_id = any ((select private.companies_with('expenses','reports'))::uuid[]));
drop policy if exists "office can add expenses" on public.expenses;
create policy "office can add expenses" on public.expenses for insert to authenticated
  with check (company_id = any ((select private.companies_with('expenses'))::uuid[]));
drop policy if exists "office can edit expenses" on public.expenses;
create policy "office can edit expenses" on public.expenses for update to authenticated
  using (company_id = any ((select private.companies_with('expenses'))::uuid[]))
  with check (company_id = any ((select private.companies_with('expenses'))::uuid[]));

-- Salaries: the owner, admins, and office staff with Salaries or Reports switched on.
drop policy if exists "owner or admin can read payroll" on public.payroll_people;
drop policy if exists "people with Salaries can read payroll" on public.payroll_people;
create policy "people with Salaries can read payroll" on public.payroll_people for select to authenticated
  using (company_id = any ((select private.companies_with('payroll','reports'))::uuid[]));
drop policy if exists "owner or admin can read salaries" on public.payroll_terms;
drop policy if exists "people with Salaries can read salaries" on public.payroll_terms;
create policy "people with Salaries can read salaries" on public.payroll_terms for select to authenticated
  using (company_id = any ((select private.companies_with('payroll','reports'))::uuid[]));
drop policy if exists "owner or admin can read payroll records" on public.payroll_items;
drop policy if exists "people with Salaries can read payroll records" on public.payroll_items;
create policy "people with Salaries can read payroll records" on public.payroll_items for select to authenticated
  using (company_id = any ((select private.companies_with('payroll','reports'))::uuid[]));

-- The staff list: names and colours for the calendar, the job form, stock history, salaries and reports.
drop policy if exists "members can read staff" on public.staff;
drop policy if exists "office can read staff" on public.staff;
create policy "office can read staff" on public.staff for select to authenticated
  using (company_id = any ((select private.companies_with('jobs','parts','payroll','reports'))::uuid[]));
drop policy if exists "office can add staff" on public.staff;
create policy "office can add staff" on public.staff for insert to authenticated
  with check (company_id = any ((select private.companies_with('jobs','payroll'))::uuid[]));
drop policy if exists "office can edit staff" on public.staff;
create policy "office can edit staff" on public.staff for update to authenticated
  using (company_id = any ((select private.companies_with('jobs','payroll'))::uuid[]))
  with check (company_id = any ((select private.companies_with('jobs','payroll'))::uuid[]));

-- Your own lead sources, services and expense categories: everyone in the office can see their names.
-- A new one can be added by someone who uses that list.
drop policy if exists "members can read options" on public.company_options;
drop policy if exists "office can read options" on public.company_options;
create policy "office can read options" on public.company_options for select to authenticated
  using (company_id = any ((select private.companies_with('leads','customers','jobs','parts','invoices','expenses','payroll','reports'))::uuid[]));
drop policy if exists "office team can add options" on public.company_options;
create policy "office team can add options" on public.company_options for insert to authenticated
  with check (
    (kind = 'lead_source' and company_id = any ((select private.companies_with('leads','jobs','expenses'))::uuid[]))
    or (kind = 'service' and company_id = any ((select private.companies_with('leads','jobs'))::uuid[]))
    or (kind = 'expense_category' and company_id = any ((select private.companies_with('expenses'))::uuid[]))
  );
revoke all on public.company_options from anon, authenticated;
grant select, insert, update on public.company_options to authenticated;

-- The company logo (Storage)
drop policy if exists "company logos: members can list" on storage.objects;
create policy "company logos: members can list"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.turned_off_at is null
                  and m.company_id::text = (storage.foldername(name))[1])
  );
drop policy if exists "company logos: owner or admin can upload" on storage.objects;
create policy "company logos: owner or admin can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.turned_off_at is null
                  and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );
drop policy if exists "company logos: owner or admin can replace" on storage.objects;
create policy "company logos: owner or admin can replace"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.turned_off_at is null
                  and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );
drop policy if exists "company logos: owner or admin can delete" on storage.objects;
create policy "company logos: owner or admin can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.turned_off_at is null
                  and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );

-- ---------- Checks that run when something is saved ----------
-- These checks look things up in other tables (is this lead ours, does this part exist, what do the parts add up to).
-- They now run with the database's own rights. Otherwise someone who can open Jobs but not Leads would lose the
-- link to the lead each time they save a job. Who may save at all is still decided by the rules above.
--
-- "Added by" (created_by) can't be changed by anyone. It only becomes empty when that person's login is deleted.
create or replace function private.added_by(p_new uuid, p_old uuid)
returns uuid
language sql stable
set search_path = ''
as $$
  select case when p_new is null and (select auth.uid()) is null then null else p_old end;
$$;

create or replace function private.customers_before_write()
returns trigger
language plpgsql security definer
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
    new.created_by := private.added_by(new.created_by, old.created_by);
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

create or replace function private.jobs_before_write()
returns trigger
language plpgsql security definer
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
    new.created_by := private.added_by(new.created_by, old.created_by);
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

create or replace function private.leads_before_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.area := nullif(btrim(coalesce(new.area, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');

  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
    new.updated_at := now();
    new.stage_changed_at := now();
    new.closed_at := case when new.stage in ('won','lost') then now() end;
  else
    -- A lead can never be moved to another company.
    new.company_id := old.company_id;
    new.created_at := old.created_at;
    new.created_by := private.added_by(new.created_by, old.created_by);
    new.updated_at := now();
    if new.stage is distinct from old.stage then
      new.stage_changed_at := now();
      new.closed_at := case when new.stage in ('won','lost') then now() end;
    else
      new.stage_changed_at := old.stage_changed_at;
      new.closed_at := old.closed_at;
    end if;
  end if;

  -- A reason only makes sense for a lost lead.
  if new.stage <> 'lost' then
    new.lost_reason := null;
  end if;
  return new;
end;
$$;

create or replace function private.staff_before_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.job_title := nullif(btrim(new.job_title), '');
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
    -- New technicians go to the end of the calendar.
    select coalesce(max(s.position), 0) + 1 into new.position from public.staff s where s.company_id = new.company_id;
  else
    new.company_id := old.company_id;
    new.created_at := old.created_at;
    new.created_by := private.added_by(new.created_by, old.created_by);
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.company_options_before_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.label := regexp_replace(btrim(new.label), '\s+', ' ', 'g');
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    -- A choice never moves to another company or changes its type.
    new.company_id := old.company_id;
    new.kind := old.kind;
    new.created_by := private.added_by(new.created_by, old.created_by);
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.parts_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_decimals integer;
begin
  new.name := btrim(new.name);
  new.code := nullif(btrim(coalesce(new.code, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    new.company_id := old.company_id;
    new.created_at := old.created_at;
    new.created_by := private.added_by(new.created_by, old.created_by);
  end if;
  new.updated_at := now();

  -- Money must fit the currency (2 or 3 digits after the point, 0 for some).
  select private.currency_decimals(c.currency) into v_decimals from public.companies c where c.id = new.company_id;
  if new.unit_cost <> round(new.unit_cost, coalesce(v_decimals, 3)) then
    raise exception 'invalid_amount' using hint = 'unit_cost';
  end if;
  if new.sell_price is not null and new.sell_price <> round(new.sell_price, coalesce(v_decimals, 3)) then
    raise exception 'invalid_amount' using hint = 'sell_price';
  end if;

  -- Two parts with the same name or code would be confusing.
  if exists (select 1 from public.parts p
             where p.company_id = new.company_id and p.id <> new.id and lower(btrim(p.name)) = lower(new.name)) then
    raise exception 'part_exists' using hint = 'name';
  end if;
  if new.code is not null and exists (select 1 from public.parts p
             where p.company_id = new.company_id and p.id <> new.id and lower(p.code) = lower(new.code)) then
    raise exception 'part_exists' using hint = 'code';
  end if;
  return new;
end;
$$;

-- These only needed the rights, the rest of them stays as it was.
alter function private.jobs_dispatch_check()    security definer;
alter function private.jobs_parts_price()       security definer;
alter function private.job_parts_before_write() security definer;
alter function private.job_parts_after_write()  security definer;
alter function private.leads_check_options()    security definer;

-- ---------- The functions that save: the section decides, not only the role ----------
-- Deleting is for the owner and admins only, whatever is switched on for someone.
create or replace function private.only_admins(p_company_id uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.has_role(p_company_id, array['owner','admin']) then
    raise exception 'not_allowed';
  end if;
end;
$$;

create or replace function private.next_job_number(p_company_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  if not private.can(p_company_id, 'jobs') then
    raise exception 'not_allowed';
  end if;
  insert into private.job_counters (company_id, last_number)
  values (p_company_id, coalesce((select max(j.number) from public.jobs j where j.company_id = p_company_id), 0) + 1)
  on conflict (company_id) do update set last_number = private.job_counters.last_number + 1
  returning last_number into v_number;
  return v_number;
end;
$$;

create or replace function private.invoice_payments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company  uuid;
  v_status   text;
  v_total    numeric;
  v_paid     numeric;
  v_currency text;
  v_tz       text;
begin
  -- Lock the invoice, so two payments saved at the same moment can't both pass the check.
  select i.company_id, i.status, i.total, i.paid_amount, c.currency, c.timezone
    into v_company, v_status, v_total, v_paid, v_currency, v_tz
  from public.invoices i
  join public.companies c on c.id = i.company_id
  where i.id = new.invoice_id
  for update of i;
  if v_company is null or not private.can(v_company, 'invoices') then
    raise exception 'not_allowed';
  end if;
  new.company_id := v_company;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.reference := nullif(btrim(coalesce(new.reference, '')), '');
  if v_status <> 'issued' then
    raise exception 'invoice_void';
  end if;
  if new.amount is null or new.amount <= 0 or new.amount <> round(new.amount, private.currency_decimals(v_currency)) then
    raise exception 'invalid_amount';
  end if;
  if new.paid_on is null or new.paid_on > (now() at time zone coalesce(v_tz, 'Asia/Kuwait'))::date then
    raise exception 'invalid_date' using hint = 'paid_on';
  end if;
  if v_paid + new.amount > v_total then
    raise exception 'payment_too_much';
  end if;
  return new;
end;
$$;

create or replace function private.part_moves_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_part     public.parts%rowtype;
  v_currency text;
  v_tz       text;
  v_decimals integer;
  v_today    date;
begin
  select * into v_part from public.parts p where p.id = new.part_id;
  if not found or not private.can(v_part.company_id, 'parts') then
    raise exception 'not_allowed';
  end if;
  select c.currency, c.timezone into v_currency, v_tz from public.companies c where c.id = v_part.company_id;
  v_decimals := private.currency_decimals(v_currency);
  v_today := (now() at time zone coalesce(v_tz, 'Asia/Kuwait'))::date;

  new.company_id := v_part.company_id;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.supplier := nullif(btrim(coalesce(new.supplier, '')), '');
  new.note := nullif(btrim(coalesce(new.note, '')), '');

  if not v_part.track_stock then
    raise exception 'stock_not_tracked';
  end if;
  new.moved_on := coalesce(new.moved_on, v_today);
  if new.moved_on > v_today or new.moved_on < date '2000-01-01' then
    raise exception 'invalid_date' using hint = 'moved_on';
  end if;

  if new.kind = 'in' then
    -- The price paid for one, typed by the person.
    if new.unit_cost is null or new.unit_cost <> round(new.unit_cost, v_decimals) then
      raise exception 'invalid_amount' using hint = 'unit_cost';
    end if;
    new.cost := round(new.quantity * new.unit_cost, v_decimals);
  elsif new.kind in ('opening','out') then
    -- Always the part's own cost at this moment (taken out = what it cost you).
    new.unit_cost := v_part.unit_cost;
    new.cost := round(abs(new.quantity) * new.unit_cost, v_decimals);
    new.supplier := null;
  else
    -- A count correction fixes the number only: no money.
    new.unit_cost := null;
    new.cost := null;
    new.supplier := null;
  end if;
  if new.cost is not null and new.cost > 99999999999 then
    raise exception 'invalid_amount';
  end if;
  return new;
end;
$$;

create or replace function public.record_stock(
  p_part_id   uuid,
  p_kind      text,
  p_quantity  numeric,
  p_unit_cost numeric default null,
  p_moved_on  date default null,
  p_supplier  text default null,
  p_note      text default null,
  p_set_cost  boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_part  public.parts%rowtype;
  v_stock numeric;
  v_qty   numeric;
  v_id    uuid;
  v_decimals integer;
begin
  -- Lock the part, so two people saving stock for it at the same moment take turns.
  select * into v_part from public.parts p where p.id = p_part_id for update;
  if not found or (select auth.uid()) is null or not private.can(v_part.company_id, 'parts') then
    raise exception 'not_allowed';
  end if;
  if p_quantity is null or p_quantity > 99999999 or p_quantity <> round(p_quantity, 2) then
    raise exception 'invalid_quantity';
  end if;
  -- Checked here, because the table would quietly round extra digits.
  select private.currency_decimals(c.currency) into v_decimals from public.companies c where c.id = v_part.company_id;
  if p_unit_cost is not null and (p_unit_cost < 0 or p_unit_cost <> round(p_unit_cost, v_decimals)) then
    raise exception 'invalid_amount' using hint = 'unit_cost';
  end if;

  if p_kind = 'in' then
    if p_quantity <= 0 then
      raise exception 'invalid_quantity';
    end if;
    insert into public.part_moves (company_id, part_id, kind, quantity, unit_cost, supplier, note, moved_on)
    values (v_part.company_id, v_part.id, 'in', p_quantity, p_unit_cost, p_supplier, p_note, p_moved_on)
    returning id into v_id;
    if p_set_cost and p_unit_cost is distinct from v_part.unit_cost then
      update public.parts set unit_cost = p_unit_cost where id = v_part.id;
    end if;
  elsif p_kind = 'out' then
    if p_quantity <= 0 then
      raise exception 'invalid_quantity';
    end if;
    insert into public.part_moves (company_id, part_id, kind, quantity, note, moved_on)
    values (v_part.company_id, v_part.id, 'out', -p_quantity, p_note, p_moved_on)
    returning id into v_id;
  elsif p_kind = 'count' then
    if p_quantity < 0 then
      raise exception 'invalid_quantity';
    end if;
    select s.in_stock into v_stock from public.parts_stock s where s.id = v_part.id;
    v_qty := p_quantity - coalesce(v_stock, 0);
    if v_qty = 0 then
      return null;
    end if;
    insert into public.part_moves (company_id, part_id, kind, quantity, note, moved_on)
    values (v_part.company_id, v_part.id, 'adjust', v_qty, p_note, p_moved_on)
    returning id into v_id;
  else
    raise exception 'invalid_quantity' using hint = 'kind';
  end if;
  return v_id;
end;
$$;

create or replace function public.save_invoice(
  p_company_id          uuid,
  p_invoice_id          uuid,
  p_job_id              uuid,
  p_invoice             jsonb,
  p_lines               jsonb,
  p_expected_updated_at timestamptz default null,
  p_customer_id         uuid default null,
  p_new_customer        jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company   public.companies%rowtype;
  v_inv       public.invoices%rowtype;
  v_job       public.jobs%rowtype;
  v_job_id    uuid;
  v_customer  uuid;
  v_phone     text;
  v_decimals  integer;
  v_today     date;
  v_issued    date;
  v_due       date;
  v_name      text := btrim(coalesce(p_invoice->>'bill_name', ''));
  v_address   text := nullif(btrim(coalesce(p_invoice->>'bill_address', '')), '');
  v_notes     text := nullif(btrim(coalesce(p_invoice->>'notes', '')), '');
  v_counts    boolean;
  v_rate      numeric;
  v_subtotal  numeric := 0;
  v_vat       numeric;
  v_count     integer;
  v_id        uuid := p_invoice_id;
  v_line      jsonb;
  v_ord       bigint;
  v_desc      text;
  v_qty       numeric;
  v_price     numeric;
  v_lines     jsonb := '[]'::jsonb;
  v_part_id   uuid;
  v_part_cost numeric;
  v_old_costs jsonb := '{}'::jsonb;
  v_sales     numeric := 0;
  v_cost      numeric := 0;
begin
  if (select auth.uid()) is null or not private.can(p_company_id, 'invoices') then
    raise exception 'not_allowed';
  end if;
  select * into v_company from public.companies c where c.id = p_company_id;
  v_decimals := private.currency_decimals(v_company.currency);
  v_today := (now() at time zone coalesce(v_company.timezone, 'Asia/Kuwait'))::date;

  if v_id is null and p_job_id is not null then
    -- New invoice from a job: lock the job, so it can't be invoiced twice at the same moment.
    select * into v_job from public.jobs j where j.id = p_job_id and j.company_id = p_company_id for update;
    if not found then
      raise exception 'job_not_found';
    end if;
    if v_job.status <> 'completed' then
      raise exception 'invoice_job_not_done';
    end if;
    if exists (select 1 from public.invoices i where i.job_id = v_job.id and i.status = 'issued') then
      raise exception 'invoice_exists';
    end if;
    v_job_id := v_job.id;
    v_customer := v_job.customer_id;
    -- New invoices use the company's VAT rate of today. Later changes don't touch old invoices.
    v_rate := v_company.vat_rate;
  elsif v_id is null then
    -- New invoice without a job: for a saved customer (or one added below).
    if p_customer_id is not null then
      select c.id into v_customer from public.customers c where c.id = p_customer_id and c.company_id = p_company_id;
      if v_customer is null then
        raise exception 'customer_not_found';
      end if;
    elsif p_new_customer is null or jsonb_typeof(p_new_customer) <> 'object' then
      raise exception 'customer_not_found';
    end if;
    v_rate := v_company.vat_rate;
  else
    select * into v_inv from public.invoices i where i.id = v_id and i.company_id = p_company_id for update;
    if not found then
      raise exception 'invoice_not_found';
    end if;
    if v_inv.status <> 'issued' then
      raise exception 'invoice_void';
    end if;
    if p_expected_updated_at is not null and v_inv.updated_at <> p_expected_updated_at then
      raise exception 'invoice_changed';
    end if;
    if v_inv.job_id is not null then
      select * into v_job from public.jobs j where j.id = v_inv.job_id for update;
      v_job_id := v_job.id;
    end if;
    -- Parts already on this invoice keep the cost they had when first saved.
    select coalesce(jsonb_object_agg(x.part_id, x.unit_cost), '{}'::jsonb) into v_old_costs
    from (select distinct on (il.part_id) il.part_id, il.unit_cost
          from public.invoice_lines il
          where il.invoice_id = v_id and il.part_id is not null and il.unit_cost is not null
          order by il.part_id, il.position) x;
    v_customer := v_inv.customer_id;
    v_rate := v_inv.vat_rate;
  end if;

  -- Dates: issued today or before; due on the issue day or later.
  begin
    v_issued := (p_invoice->>'issued_on')::date;
    v_due := (p_invoice->>'due_on')::date;
  exception when others then
    raise exception 'invalid_date';
  end;
  if v_issued is null or v_issued > v_today then
    raise exception 'invalid_date' using hint = 'issued_on';
  end if;
  if v_due is null or v_due < v_issued then
    raise exception 'invalid_date' using hint = 'due_on';
  end if;
  -- Count in profit: only a choice for invoices without a job (a job counts through the job).
  if v_job_id is not null then
    v_counts := true;
  elsif p_invoice ? 'counts_in_profit' then
    if jsonb_typeof(p_invoice->'counts_in_profit') <> 'boolean' then
      raise exception 'invalid_invoice' using hint = 'counts_in_profit';
    end if;
    v_counts := (p_invoice->>'counts_in_profit')::boolean;
  else
    v_counts := coalesce(v_inv.counts_in_profit, true);
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 120 then
    raise exception 'invalid_invoice' using hint = 'bill_name';
  end if;
  if char_length(coalesce(v_address, '')) > 500 or char_length(coalesce(v_notes, '')) > 1000 then
    raise exception 'invalid_invoice' using hint = 'too_long';
  end if;

  -- Lines: check each one and work out its total (rounded like the app does).
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'invalid_line';
  end if;
  v_count := jsonb_array_length(p_lines);
  if v_count < 1 or v_count > 50 then
    raise exception 'invalid_line' using hint = 'count';
  end if;
  for v_line, v_ord in select x, o from jsonb_array_elements(p_lines) with ordinality as t(x, o) loop
    v_desc := btrim(coalesce(v_line->>'description', ''));
    begin
      v_qty := (v_line->>'quantity')::numeric;
      v_price := coalesce(nullif(v_line->>'unit_price', ''), '0')::numeric;
      v_part_id := nullif(v_line->>'part_id', '')::uuid;
    exception when others then
      raise exception 'invalid_line';
    end;
    -- A part from your list, sold on an invoice without a job: it leaves stock and its cost is kept.
    -- (On a job's invoice the job already has the parts, so lines are never linked there.)
    v_part_cost := null;
    if v_job_id is not null then
      v_part_id := null;
    elsif v_part_id is not null then
      select p.unit_cost into v_part_cost from public.parts p where p.id = v_part_id and p.company_id = p_company_id;
      if not found then
        raise exception 'part_not_found';
      end if;
      if v_old_costs ? v_part_id::text then
        v_part_cost := (v_old_costs->>v_part_id::text)::numeric;
      end if;
    end if;
    if char_length(v_desc) < 1 or char_length(v_desc) > 300
       or v_qty is null or v_qty <= 0 or v_qty > 99999999 or v_qty <> round(v_qty, 2)
       or v_price < 0 or v_price > 99999999999 or v_price <> round(v_price, v_decimals) then
      raise exception 'invalid_line';
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price, v_decimals);
    if v_part_id is not null then
      v_sales := v_sales + round(v_qty * v_price, v_decimals);
      v_cost := v_cost + round(v_qty * v_part_cost, v_decimals);
    end if;
    v_lines := v_lines || jsonb_build_object('d', v_desc, 'q', v_qty, 'p', v_price, 't', round(v_qty * v_price, v_decimals), 'o', v_ord,
      'pid', v_part_id, 'c', v_part_cost, 'ct', coalesce(round(v_qty * v_part_cost, v_decimals), 0));
  end loop;
  if v_subtotal <= 0 then
    raise exception 'invalid_invoice' using hint = 'empty';
  end if;
  if v_subtotal > 99999999999 then
    raise exception 'invalid_line';
  end if;
  v_vat := round(v_subtotal * v_rate / 100, v_decimals);

  -- A new customer typed on the invoice is saved now (its own checks apply: name, phone).
  if v_customer is null then
    insert into public.customers (company_id, name, phone, phone_country, area, address)
    values (
      p_company_id,
      p_new_customer->>'name',
      nullif(p_new_customer->>'phone', ''),
      nullif(p_new_customer->>'phone_country', ''),
      nullif(p_new_customer->>'area', ''),
      nullif(p_new_customer->>'address', '')
    )
    returning id into v_customer;
  end if;

  select c.phone into v_phone from public.customers c where c.id = v_customer;

  if v_id is null then
    insert into public.invoices (company_id, number, job_id, customer_id, status, issued_on, due_on, bill_name, bill_phone, bill_address,
                                 seller, subtotal, vat_rate, vat_amount, total, notes, counts_in_profit, created_by, created_at, updated_at)
    values (p_company_id, private.next_invoice_number(p_company_id), v_job_id, v_customer, 'issued', v_issued, v_due, v_name, v_phone, v_address,
            '{}'::jsonb, v_subtotal, v_rate, v_vat, v_subtotal + v_vat, v_notes, v_counts, (select auth.uid()), now(), now())
    returning id into v_id;
  else
    if v_subtotal + v_vat < v_inv.paid_amount then
      raise exception 'invoice_below_paid';
    end if;
    update public.invoices set
      issued_on = v_issued, due_on = v_due, bill_name = v_name, bill_phone = v_phone, bill_address = v_address,
      subtotal = v_subtotal, vat_amount = v_vat, total = v_subtotal + v_vat, notes = v_notes, counts_in_profit = v_counts, updated_at = now()
    where id = v_id;
    delete from public.invoice_lines where invoice_id = v_id;
  end if;

  -- Your company details as of this save, printed on the invoice.
  update public.invoices set seller = jsonb_strip_nulls(jsonb_build_object(
    'name', v_company.name,
    'address', v_company.invoice_address,
    'phone', v_company.invoice_phone,
    'email', v_company.invoice_email,
    'vat_number', v_company.vat_number,
    'footer', v_company.invoice_footer
  )) where id = v_id;

  insert into public.invoice_lines (company_id, invoice_id, description, quantity, unit_price, line_total, position, part_id, unit_cost, cost_total)
  select p_company_id, v_id, l->>'d', (l->>'q')::numeric, (l->>'p')::numeric, (l->>'t')::numeric, (l->>'o')::integer,
         nullif(l->>'pid', '')::uuid, nullif(l->>'c', '')::numeric, (l->>'ct')::numeric
  from jsonb_array_elements(v_lines) as l;

  -- What the parts on this invoice sold for and cost you (only lines from your parts list).
  update public.invoices set parts_sales = v_sales, parts_cost = v_cost where id = v_id;

  -- From a job: the job's charge is the invoice amount before VAT, so revenue and the invoice always agree.
  -- Without a job: if counts_in_profit, the invoice itself is revenue on its invoice date (before VAT).
  if v_job_id is not null and v_job.charge is distinct from v_subtotal then
    update public.jobs set charge = v_subtotal where id = v_job_id;
  end if;
  return v_id;
end;
$$;

drop function if exists public.save_part(uuid, uuid, jsonb, numeric);
create or replace function public.save_part(
  p_company_id uuid,
  p_part_id    uuid,
  p_part       jsonb,
  p_opening    numeric default null,
  -- Editing: the updated_at of the part as it was when the form was opened.
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id       uuid;
  v_decimals integer;
  v_cost     numeric;
  v_sell     numeric;
  v_low      numeric;
begin
  if (select auth.uid()) is null or not private.can(p_company_id, 'parts') then
    raise exception 'not_allowed';
  end if;
  if p_opening is not null and (p_opening < 0 or p_opening > 99999999 or p_opening <> round(p_opening, 2)) then
    raise exception 'invalid_quantity';
  end if;
  -- Checked here too, because the table would quietly round extra digits.
  select private.currency_decimals(c.currency) into v_decimals from public.companies c where c.id = p_company_id;
  begin
    v_cost := coalesce(nullif(p_part->>'unit_cost', '')::numeric, 0);
    v_sell := nullif(p_part->>'sell_price', '')::numeric;
    v_low  := nullif(p_part->>'low_at', '')::numeric;
  exception when others then
    raise exception 'invalid_amount';
  end;
  if v_cost <> round(v_cost, v_decimals) then
    raise exception 'invalid_amount' using hint = 'unit_cost';
  end if;
  if v_sell is not null and v_sell <> round(v_sell, v_decimals) then
    raise exception 'invalid_amount' using hint = 'sell_price';
  end if;
  if v_low is not null and v_low <> round(v_low, 2) then
    raise exception 'invalid_quantity' using hint = 'low_at';
  end if;

  if p_part_id is null then
    insert into public.parts (company_id, name, code, unit, unit_cost, sell_price, track_stock, low_at, notes)
    values (
      p_company_id,
      coalesce(p_part->>'name', ''),
      nullif(p_part->>'code', ''),
      coalesce(nullif(p_part->>'unit', ''), 'piece'),
      v_cost,
      v_sell,
      coalesce((p_part->>'track_stock')::boolean, true),
      v_low,
      p_part->>'notes'
    )
    returning id into v_id;
    if coalesce(p_opening, 0) > 0 and coalesce((p_part->>'track_stock')::boolean, true) then
      insert into public.part_moves (company_id, part_id, kind, quantity)
      values (p_company_id, v_id, 'opening', p_opening);
    end if;
  else
    update public.parts set
      name        = coalesce(p_part->>'name', ''),
      code        = nullif(p_part->>'code', ''),
      unit        = coalesce(nullif(p_part->>'unit', ''), unit),
      unit_cost   = v_cost,
      sell_price  = v_sell,
      track_stock = coalesce((p_part->>'track_stock')::boolean, track_stock),
      low_at      = v_low,
      notes       = p_part->>'notes'
    where id = p_part_id and company_id = p_company_id
      and (p_expected_updated_at is null or updated_at = p_expected_updated_at)
    returning id into v_id;
    if v_id is null then
      if exists (select 1 from public.parts p where p.id = p_part_id and p.company_id = p_company_id) then
        raise exception 'part_changed';
      end if;
      raise exception 'part_not_found';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_part(uuid, uuid, jsonb, numeric, timestamptz) from public, anon;
grant execute on function public.save_part(uuid, uuid, jsonb, numeric, timestamptz) to authenticated;

-- A job that was made from a lead: the lead gets the job's customer, and one that was still open becomes Won.
-- Someone who can open Jobs but not Leads can save such a job too, so this doesn't look at Leads.
create or replace function private.lead_got_job(p_company_id uuid, p_lead_id uuid, p_customer_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can(p_company_id, 'jobs') then
    raise exception 'not_allowed';
  end if;
  update public.leads l set
    customer_id = p_customer_id,
    stage = case when l.stage in ('new','contacted','quote_sent') then 'won' else l.stage end
  where l.id = p_lead_id and l.company_id = p_company_id
    -- Nothing new for the lead: leave it alone, or someone who has it open would be told that it was changed.
    and (l.customer_id is distinct from p_customer_id or l.stage in ('new','contacted','quote_sent'));
end;
$$;

-- The old version had one setting less. Two versions next to each other would confuse the API.
drop function if exists public.save_job(uuid, uuid, uuid, jsonb, jsonb, jsonb);
create or replace function public.save_job(
  p_company_id   uuid,
  p_job_id       uuid,
  p_customer_id  uuid,
  p_new_customer jsonb,
  p_job          jsonb,
  p_parts        jsonb,
  -- Editing: the updated_at of the job as it was when the form was opened.
  p_expected_updated_at timestamptz default null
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
  v_saved_at timestamptz;
begin
  if v_job is not null then
    -- Hold the job while it is saved. When someone else saved it after the form was opened, say so
    -- instead of quietly putting the older version back.
    select j.updated_at into v_saved_at from public.jobs j where j.id = v_job and j.company_id = p_company_id for update;
    if not found then
      if private.can(p_company_id, 'jobs') then
        raise exception 'job_not_found';
      end if;
      raise exception 'not_allowed';
    end if;
    if p_expected_updated_at is not null and v_saved_at <> p_expected_updated_at then
      raise exception 'job_changed';
    end if;
  end if;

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
    -- The old parts go first, so the new charge is checked against the new parts only.
    delete from public.job_parts where job_id = v_job and company_id = p_company_id;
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
  end if;

  -- Costs and prices must fit the currency (checked here, because the table would quietly round extra digits).
  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) as x,
         lateral (select private.currency_decimals(c.currency) as d from public.companies c where c.id = p_company_id) cur
    where (nullif(x->>'unit_cost', '') is not null and (x->>'unit_cost')::numeric <> round((x->>'unit_cost')::numeric, cur.d))
       or (nullif(x->>'unit_price', '') is not null and (x->>'unit_price')::numeric <> round((x->>'unit_price')::numeric, cur.d))
  ) then
    raise exception 'invalid_amount';
  end if;

  insert into public.job_parts (company_id, job_id, part_id, name, quantity, unit_cost, unit_price, position)
  select p_company_id, v_job, nullif(x->>'part_id', '')::uuid, x->>'name', (x->>'quantity')::numeric,
         coalesce(nullif(x->>'unit_cost', '')::numeric, 0), nullif(x->>'unit_price', '')::numeric, t.ord::integer
  from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) with ordinality as t(x, ord);

  -- A job made from a lead links the lead to its customer. A lead that was still open becomes Won.
  if v_lead is not null then
    perform private.lead_got_job(p_company_id, v_lead, v_customer);
  end if;
  return v_job;
end;
$$;
revoke all on function public.save_job(uuid, uuid, uuid, jsonb, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.save_job(uuid, uuid, uuid, jsonb, jsonb, jsonb, timestamptz) to authenticated;

-- Salaries: someone with the Salaries switch can add and change, only the owner and admins can delete.
create or replace function private.payroll_lock(p_staff_id uuid, p_updated_at timestamptz)
returns public.payroll_people
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person public.payroll_people;
begin
  select * into v_person from public.payroll_people p where p.staff_id = p_staff_id for update;
  if not found then
    raise exception 'payroll_changed';
  end if;
  if (select auth.uid()) is null or not private.can(v_person.company_id, 'payroll') then
    raise exception 'not_allowed';
  end if;
  if p_updated_at is not null and v_person.updated_at <> p_updated_at then
    raise exception 'payroll_changed';
  end if;
  return v_person;
end;
$$;

create or replace function public.payroll_add(
  p_company_id   uuid,
  p_staff_id     uuid,
  p_person       jsonb,
  p_since        date,
  p_terms        jsonb,
  p_first_month  date default null,
  p_first_amount numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company public.companies%rowtype;
  v_staff   uuid := p_staff_id;
  v_terms   public.payroll_terms;
  v_first   date;
begin
  if (select auth.uid()) is null or not private.can(p_company_id, 'payroll') then
    raise exception 'not_allowed';
  end if;
  select * into v_company from public.companies c where c.id = p_company_id;
  v_terms := private.payroll_read_terms(p_terms, private.currency_decimals(v_company.currency));
  if p_since is null or p_since < date '2000-01-01' or p_since > (now() at time zone v_company.timezone)::date + 366 then
    raise exception 'invalid_date' using hint = 'since';
  end if;

  if v_staff is null then
    insert into public.staff (company_id, name, phone, phone_country, color, is_technician, job_title)
    values (
      p_company_id,
      p_person->>'name',
      nullif(p_person->>'phone', ''),
      nullif(p_person->>'phone_country', ''),
      coalesce(nullif(p_person->>'color', ''), 'slate'),
      coalesce((p_person->>'is_technician')::boolean, false),
      p_person->>'job_title'
    )
    returning id into v_staff;
  else
    -- This also locks the person, so nobody can be added twice at the same moment.
    update public.staff s
    set job_title = case when p_person ? 'job_title' then p_person->>'job_title' else s.job_title end
    where s.id = v_staff and s.company_id = p_company_id;
    if not found then
      raise exception 'not_allowed';
    end if;
    if exists (select 1 from public.payroll_people p where p.staff_id = v_staff) then
      raise exception 'payroll_exists';
    end if;
  end if;

  v_first := private.first_salary_month(p_since, v_terms.timing, v_terms.pay_day, v_company.month_start_day);
  if p_first_month is not null and p_first_month <> v_first then
    raise exception 'payroll_changed';
  end if;
  insert into public.payroll_people (staff_id, company_id, since) values (v_staff, p_company_id, p_since);
  insert into public.payroll_terms (staff_id, company_id, from_month, basic, housing, transport, other_allowance, pay_day, timing)
  values (v_staff, p_company_id, v_first, v_terms.basic, v_terms.housing, v_terms.transport, v_terms.other_allowance, v_terms.pay_day, v_terms.timing);
  if p_first_amount is not null then
    insert into public.payroll_items (staff_id, company_id, month, kind, amount)
    values (v_staff, p_company_id, v_first, 'salary', private.payroll_amount(p_first_amount::text, private.currency_decimals(v_company.currency)));
  end if;
  return v_staff;
end;
$$;

create or replace function public.payroll_delete_change(p_staff_id uuid, p_updated_at timestamptz, p_from_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person public.payroll_people;
begin
  v_person := private.payroll_lock(p_staff_id, p_updated_at);
  -- "Undo the stop" comes here too. It takes no salary away, so everyone with Salaries can do it.
  if not exists (select 1 from public.payroll_terms t where t.staff_id = p_staff_id and t.from_month = p_from_month and t.stopped) then
    perform private.only_admins(v_person.company_id);
  end if;
  delete from public.payroll_terms t
  where t.staff_id = p_staff_id and t.from_month = p_from_month
    and t.from_month > (select min(x.from_month) from public.payroll_terms x where x.staff_id = p_staff_id);
  if not found then
    raise exception 'payroll_changed';
  end if;
  -- Without "came back in March", records from March on have no salary to belong to.
  delete from public.payroll_items i where i.staff_id = p_staff_id and i.month >= p_from_month and private.payroll_salary_in(p_staff_id, i.month) is null;
  perform private.payroll_finish(p_staff_id);
end;
$$;

create or replace function public.payroll_delete(p_staff_id uuid, p_updated_at timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person public.payroll_people;
begin
  v_person := private.payroll_lock(p_staff_id, p_updated_at);
  perform private.only_admins(v_person.company_id);
  delete from public.payroll_people p where p.staff_id = p_staff_id;
  delete from public.staff s
  where s.id = p_staff_id and not s.is_technician
    and not exists (select 1 from public.jobs j where j.technician_id = s.id);
  return found;
end;
$$;

create or replace function public.payroll_delete_item(p_staff_id uuid, p_updated_at timestamptz, p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person public.payroll_people;
begin
  v_person := private.payroll_lock(p_staff_id, p_updated_at);
  perform private.only_admins(v_person.company_id);
  delete from public.payroll_items i where i.id = p_item_id and i.staff_id = p_staff_id;
  if not found then
    raise exception 'payroll_changed';
  end if;
  perform private.payroll_finish(p_staff_id);
end;
$$;

-- ---------- Stock that is right for everyone ----------
-- What is in stock is worked out from stock records, jobs and invoices. Someone who can open Parts but not
-- Jobs or Invoices would get wrong numbers, so the sums come from this function. It returns quantities only.
-- It is only used by the list below, which shows just the parts a person may see.
create or replace function private.part_stock(
  p_part_id uuid,
  out moved numeric, out done_qty numeric, out open_qty numeric, out job_lines integer,
  out sold_qty numeric, out sale_lines integer
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  select coalesce(sum(m.quantity), 0) into moved
  from public.part_moves m where m.part_id = p_part_id;

  select coalesce(sum(jp.quantity) filter (where j.status = 'completed'), 0),
         coalesce(sum(jp.quantity) filter (where j.status in ('scheduled','in_progress')), 0),
         count(*)
    into done_qty, open_qty, job_lines
  from public.job_parts jp join public.jobs j on j.id = jp.job_id
  where jp.part_id = p_part_id;

  -- Invoices without a job. A job's own invoice never takes stock, because the job already did.
  select coalesce(sum(il.quantity) filter (where i.status = 'issued'), 0), count(*)
    into sold_qty, sale_lines
  from public.invoice_lines il join public.invoices i on i.id = il.invoice_id
  where il.part_id = p_part_id and i.job_id is null;
end;
$$;
revoke all on function private.part_stock(uuid) from public, anon;
grant execute on function private.part_stock(uuid) to authenticated;

-- The same list with the same columns as before, and at the end who added the part.
create or replace view public.parts_stock with (security_invoker = true) as
select
  p.id, p.company_id, p.name, p.code, p.unit, p.unit_cost, p.sell_price, p.track_stock, p.low_at, p.active, p.notes,
  p.created_at, p.updated_at,
  s.moved - s.done_qty - s.sold_qty as in_stock,
  s.open_qty                        as reserved,
  s.done_qty + s.sold_qty           as used,
  s.job_lines,
  s.sale_lines,
  p.created_by
from public.parts p
cross join lateral private.part_stock(p.id) s;
revoke all on public.parts_stock from anon, authenticated;
grant select on public.parts_stock to authenticated;

-- The history of one part: the jobs that used it, and the invoices without a job that sold it.
-- Someone with only Parts sees the job's number and the quantity, so the history adds up, but not the customer.
create or replace function public.part_uses(p_part_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_names   boolean;
begin
  select p.company_id into v_company from public.parts p where p.id = p_part_id;
  if v_company is null or not private.can(v_company, 'parts', 'reports') then
    raise exception 'not_allowed';
  end if;
  v_names := private.can(v_company, 'customers', 'reports');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', jp.id, 'quantity', jp.quantity, 'unit_cost', jp.unit_cost, 'total_cost', jp.total_cost,
      'job', jsonb_build_object(
        'id', j.id, 'number', j.number, 'status', j.status, 'scheduled_on', j.scheduled_on, 'done_on', j.done_on,
        'technician_id', j.technician_id, 'created_at', j.created_at,
        'customer', case when v_names then jsonb_build_object('name', c.name) end)
    ) order by jp.id)
    from public.job_parts jp
    join public.jobs j on j.id = jp.job_id
    join public.customers c on c.id = j.customer_id
    where jp.part_id = p_part_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.part_sales(p_part_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_names   boolean;
begin
  select p.company_id into v_company from public.parts p where p.id = p_part_id;
  if v_company is null or not private.can(v_company, 'parts', 'reports') then
    raise exception 'not_allowed';
  end if;
  v_names := private.can(v_company, 'customers', 'reports');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', il.id, 'quantity', il.quantity, 'unit_price', il.unit_price, 'line_total', il.line_total,
      'unit_cost', il.unit_cost, 'cost_total', il.cost_total,
      'invoice', jsonb_build_object(
        'id', i.id, 'number', i.number, 'status', i.status, 'issued_on', i.issued_on, 'job_id', i.job_id,
        'bill_name', case when v_names then i.bill_name end, 'created_at', i.created_at)
    ) order by il.id)
    from public.invoice_lines il
    join public.invoices i on i.id = il.invoice_id
    where il.part_id = p_part_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.part_uses(uuid)  from public, anon;
revoke all on function public.part_sales(uuid) from public, anon;
grant execute on function public.part_uses(uuid)  to authenticated;
grant execute on function public.part_sales(uuid) to authenticated;

-- ---------- A job and its invoice ----------
-- A job that is billed is locked, so everyone with Jobs must see that it has an invoice, also without Invoices.
-- The app reads this like a column of jobs: the number and the status, never an amount.
create or replace function public.job_invoices(job public.jobs)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status) order by i.number), '[]'::jsonb)
  from public.invoices i
  where i.job_id = job.id
    and private.can(i.company_id, 'jobs', 'invoices', 'reports');
$$;
revoke all on function public.job_invoices(public.jobs) from public, anon;
grant execute on function public.job_invoices(public.jobs) to authenticated;
create index if not exists invoices_job_idx on public.invoices (job_id) where job_id is not null;

-- ---------- "Added by" ----------
-- The names of everyone who works or worked here, to show who added a record.
create or replace function public.team_names(p_company_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(m.user_id, m.full_name), '{}'::jsonb)
  from public.company_members m
  where m.company_id = p_company_id
    and m.full_name is not null
    and private.can(p_company_id, 'leads','customers','jobs','parts','invoices','expenses','payroll','reports');
$$;
revoke all on function public.team_names(uuid) from public, anon;
grant execute on function public.team_names(uuid) to authenticated;

-- ---------- What a technician sees ----------
-- Only the jobs given to them: what still has to be done, what was cancelled for today or later, and what they
-- did in the last 90 days. No price, no cost, nothing of anyone else. Technicians can read no other table.
create or replace function public.my_jobs()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me    public.company_members%rowtype;
  v_today date;
begin
  select * into v_me from public.company_members m
  where m.user_id = (select auth.uid()) and m.turned_off_at is null and m.role = 'technician'
  limit 1;
  if not found then
    raise exception 'not_allowed';
  end if;
  select (now() at time zone c.timezone)::date into v_today from public.companies c where c.id = v_me.company_id;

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
        where p.job_id = j.id), '[]'::jsonb)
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
revoke all on function public.my_jobs() from public, anon;
grant execute on function public.my_jobs() to authenticated;

-- ---------- Invitations and new-password links ----------
-- Kept where the browser can't reach them. The functions below are the only way in, and only the owner and
-- admins get a link back from them.
create table if not exists private.company_invites (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  -- invite: someone new joins. password: someone in the team chooses a new password.
  kind         text not null default 'invite' check (kind in ('invite','password')),
  token        text not null unique,
  name         text not null check (char_length(name) between 1 and 80),
  email        text check (email is null or char_length(email) <= 254),
  phone        text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  role         text not null check (role in ('admin','office','technician')),
  sections     text[],
  hide_phones  boolean not null default false,
  staff_id     uuid references public.staff(id) on delete set null,
  -- password links: whose password
  user_id      uuid references auth.users(id) on delete cascade,
  lang         text not null default 'en' check (lang in ('en','ar')),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  used_at      timestamptz,
  used_by      uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  -- the last time the link was emailed
  emailed_at   timestamptz,
  check (kind = 'invite' or user_id is not null)
);
create index if not exists company_invites_company_idx on private.company_invites (company_id, created_at);

-- Every email that was sent, so nobody can use the app to send lots of emails.
create table if not exists private.sent_emails (
  id         bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  invite_id  uuid references private.company_invites(id) on delete cascade,
  sent_at    timestamptz not null default now()
);
create index if not exists sent_emails_company_idx on private.sent_emails (company_id, sent_at);

alter table private.company_invites enable row level security;
alter table private.sent_emails     enable row level security;
revoke all on private.company_invites from public, anon, authenticated;
revoke all on private.sent_emails     from public, anon, authenticated;

-- One login works for one company at a time. This makes two tries at the same moment wait for each other.
create or replace function private.one_at_a_time(p_user_id uuid)
returns void
language sql volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('one company per login ' || p_user_id::text, 0));
$$;

create or replace function private.has_company(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.company_members m where m.user_id = p_user_id and m.turned_off_at is null);
$$;

-- 32 letters and numbers nobody can guess.
create or replace function private.new_token()
returns text
language sql volatile
set search_path = ''
as $$
  select replace(gen_random_uuid()::text, '-', '');
$$;

-- The sections that were switched on, tidied up. Jobs and invoices always belong to a customer, so Customers
-- comes with them. The normal set is kept as "normal" (null), so sections that are built later are included.
create or replace function private.clean_sections(p_role text, p_sections jsonb)
returns text[]
language plpgsql immutable
set search_path = ''
as $$
declare
  v_all    constant text[] := array['leads','customers','jobs','parts','invoices','expenses','payroll','reports'];
  v_wanted text[];
  v_list   text[];
begin
  if p_role <> 'office' or p_sections is null or jsonb_typeof(p_sections) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_sections) <> 'array' then
    raise exception 'invalid_access';
  end if;
  v_wanted := array(select jsonb_array_elements_text(p_sections));
  if not (v_wanted <@ v_all) then
    raise exception 'invalid_access';
  end if;
  if v_wanted && array['jobs','invoices'] then
    v_wanted := v_wanted || array['customers'];
  end if;
  select coalesce(array_agg(s.name order by s.n), '{}'::text[]) into v_list
  from unnest(v_all) with ordinality as s(name, n)
  where s.name = any (v_wanted);
  return case when v_list = private.standard_sections() then null else v_list end;
end;
$$;

-- May the signed-in person manage someone with this role? Admins manage office staff and technicians,
-- the owner manages admins too. Nobody manages the owner.
create or replace function private.may_manage(p_company_id uuid, p_role text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and case
    when p_role = 'admin' then private.has_role(p_company_id, array['owner'])
    when p_role in ('office','technician') then private.has_role(p_company_id, array['owner','admin'])
    else false
  end;
$$;

-- An invitation as the Team page needs it. The link itself only for someone who may manage this person.
create or replace function private.invite_json(p_invite private.company_invites)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_invite.id, 'kind', p_invite.kind, 'user_id', p_invite.user_id,
    'name', p_invite.name, 'email', p_invite.email, 'phone', p_invite.phone,
    'role', p_invite.role, 'sections', p_invite.sections, 'hide_phones', p_invite.hide_phones, 'staff_id', p_invite.staff_id,
    'lang', p_invite.lang, 'created_at', p_invite.created_at, 'expires_at', p_invite.expires_at,
    'expired', p_invite.expires_at <= now(), 'emailed_at', p_invite.emailed_at,
    'token', case when private.may_manage(p_invite.company_id, p_invite.role) then p_invite.token end
  );
$$;

-- The person in the staff list a login belongs to.
-- * Someone picked from the list: that person.
-- * A technician who isn't in the list yet is added to it, so jobs can be given to them at once.
-- * A technician must be on the calendar.
create or replace function private.team_staff(p_company_id uuid, p_role text, p_name text, p_person jsonb, p_user_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id    uuid := nullif(p_person->>'staff_id', '')::uuid;
  v_staff public.staff%rowtype;
begin
  if v_id is not null then
    select * into v_staff from public.staff s where s.id = v_id and s.company_id = p_company_id;
    if not found then
      raise exception 'staff_not_found';
    end if;
  elsif p_role = 'technician' then
    -- Two people in the list never have the same name, so this is the same person.
    select * into v_staff from public.staff s
    where s.company_id = p_company_id and lower(regexp_replace(btrim(s.name), '\s+', ' ', 'g')) = lower(p_name);
    if not found then
      insert into public.staff (company_id, name, phone, phone_country, color, is_technician)
      values (p_company_id, p_name, nullif(p_person->>'phone', ''), nullif(p_person->>'phone_country', ''),
              coalesce(nullif(p_person->>'color', ''), 'blue'), true)
      returning * into v_staff;
    end if;
  else
    return null;
  end if;

  if exists (
    select 1 from public.company_members m
    where m.staff_id = v_staff.id and m.turned_off_at is null and m.user_id is distinct from p_user_id
  ) then
    raise exception 'staff_has_login';
  end if;
  if p_role = 'technician' and not (v_staff.is_technician and v_staff.active) then
    update public.staff s set is_technician = true, active = true where s.id = v_staff.id;
  end if;
  return v_staff.id;
end;
$$;

-- ---------- The Team page ----------
create or replace function public.team(p_company_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.only_admins(p_company_id);
  return jsonb_build_object(
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'name', m.full_name, 'email', u.email, 'phone', m.phone, 'role', m.role,
        'sections', m.sections, 'hide_phones', m.hide_phones, 'staff_id', m.staff_id,
        'joined_at', m.created_at, 'turned_off_at', m.turned_off_at, 'updated_at', m.updated_at
      ) order by m.created_at, m.user_id), '[]'::jsonb)
      from public.company_members m
      left join auth.users u on u.id = m.user_id
      where m.company_id = p_company_id
    ),
    -- Invitations that are waiting (also those that stopped working, so they can be sent again),
    -- and new-password links that still work.
    'invites', (
      select coalesce(jsonb_agg(private.invite_json(i) order by i.created_at desc, i.id), '[]'::jsonb)
      from private.company_invites i
      where i.company_id = p_company_id and i.used_at is null and i.cancelled_at is null
        and (i.kind = 'invite' or i.expires_at > now())
    )
  );
end;
$$;

-- Invites someone. p_person: name, email, phone, phone_country, role, sections, hide_phones, staff_id, color, lang.
-- p_replaces: an invitation that is still waiting and is changed (a typing mistake in the email, for example).
-- Its link stops working and a new one is made, because the old link may have gone to the wrong person.
create or replace function public.team_invite(p_company_id uuid, p_person jsonb, p_replaces uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_role   text := p_person->>'role';
  v_name   text := regexp_replace(btrim(coalesce(p_person->>'name', '')), '\s+', ' ', 'g');
  v_email  text := nullif(lower(btrim(coalesce(p_person->>'email', ''))), '');
  v_phone  text := nullif(btrim(coalesce(p_person->>'phone', '')), '');
  v_staff  uuid;
  v_member public.company_members%rowtype;
  v_invite private.company_invites%rowtype;
begin
  if v_role is null or v_role not in ('admin','office','technician') then
    raise exception 'invalid_access';
  end if;
  if not private.may_manage(p_company_id, v_role) then
    raise exception 'not_allowed';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'invalid_name';
  end if;
  -- The same rule as Supabase and web browsers: anything else could never sign in.
  if v_email is not null and (
    char_length(v_email) > 254
    or v_email !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ) then
    raise exception 'invalid_email';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'invalid_phone';
  end if;
  -- One invitation of a company at a time, so two admins can't invite the same person twice.
  perform 1 from public.companies c where c.id = p_company_id for update;

  if p_replaces is not null then
    select * into v_invite from private.company_invites i where i.id = p_replaces and i.company_id = p_company_id and i.kind = 'invite';
    if not found or not private.may_manage(p_company_id, v_invite.role) then
      raise exception 'not_allowed';
    end if;
    if v_invite.used_at is not null then
      raise exception 'invite_used';
    end if;
    if v_invite.cancelled_at is not null then
      raise exception 'invite_cancelled';
    end if;
    update private.company_invites i set cancelled_at = now() where i.id = p_replaces;
  end if;

  if v_email is not null then
    select m.* into v_member
    from public.company_members m join auth.users u on u.id = m.user_id
    where m.company_id = p_company_id and lower(u.email) = v_email;
    if found then
      if v_member.turned_off_at is not null then
        raise exception 'member_turned_off';
      end if;
      raise exception 'member_exists';
    end if;
  end if;
  v_staff := private.team_staff(p_company_id, v_role, v_name, p_person, null);

  -- An older invitation for the same person that stopped working makes room for the new one.
  update private.company_invites i set cancelled_at = now()
  where i.company_id = p_company_id and i.kind = 'invite' and i.used_at is null and i.cancelled_at is null
    and i.expires_at <= now() and (i.email = v_email or i.staff_id = v_staff);
  if exists (
    select 1 from private.company_invites i
    where i.company_id = p_company_id and i.kind = 'invite' and i.used_at is null and i.cancelled_at is null
      and (i.email = v_email or i.staff_id = v_staff)
  ) then
    raise exception 'invite_exists';
  end if;
  if (select count(*) from private.company_invites i
      where i.company_id = p_company_id and i.kind = 'invite' and i.used_at is null and i.cancelled_at is null) >= 200 then
    raise exception 'too_many_invites';
  end if;

  insert into private.company_invites (company_id, kind, token, name, email, phone, role, sections, hide_phones, staff_id, lang, created_by, expires_at)
  values (
    p_company_id, 'invite', private.new_token(), v_name, v_email, v_phone, v_role,
    private.clean_sections(v_role, p_person->'sections'),
    v_role = 'technician' and coalesce((p_person->>'hide_phones')::boolean, false),
    v_staff,
    case when p_person->>'lang' = 'ar' then 'ar' else 'en' end,
    (select auth.uid()), now() + interval '7 days'
  )
  returning * into v_invite;
  return private.invite_json(v_invite);
end;
$$;

-- "Send again": the same link gets its full time back. One that stopped working gets a new link.
create or replace function public.team_link(p_invite_id uuid, p_lang text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
begin
  select * into v_invite from private.company_invites i where i.id = p_invite_id for update;
  if not found or not private.may_manage(v_invite.company_id, v_invite.role) then
    raise exception 'not_allowed';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used';
  end if;
  if v_invite.cancelled_at is not null then
    raise exception 'invite_cancelled';
  end if;
  update private.company_invites i set
    token = case when i.expires_at <= now() then private.new_token() else i.token end,
    expires_at = now() + case when i.kind = 'password' then interval '24 hours' else interval '7 days' end,
    lang = case when p_lang in ('en','ar') then p_lang else i.lang end
  where i.id = p_invite_id
  returning * into v_invite;
  return private.invite_json(v_invite);
end;
$$;

-- The link stops working at once.
create or replace function public.team_cancel_invite(p_invite_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
begin
  select * into v_invite from private.company_invites i where i.id = p_invite_id for update;
  if not found or not private.may_manage(v_invite.company_id, v_invite.role) then
    raise exception 'not_allowed';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used';
  end if;
  update private.company_invites i set cancelled_at = coalesce(i.cancelled_at, now()) where i.id = p_invite_id;
end;
$$;

-- Changes someone in the team: name, phone, role, sections, hide_phones, staff_id. Only what is given changes.
create or replace function public.team_update(p_company_id uuid, p_user_id uuid, p_person jsonb, p_expected_updated_at timestamptz default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.company_members%rowtype;
  v_role   text;
  v_name   text;
  v_phone  text;
  v_staff  uuid;
  v_self   boolean := p_user_id = (select auth.uid());
begin
  perform private.only_admins(p_company_id);
  select * into v_member from public.company_members m where m.company_id = p_company_id and m.user_id = p_user_id for update;
  if not found then
    raise exception 'member_not_found';
  end if;
  v_role := coalesce(p_person->>'role', v_member.role);
  -- Everyone can change their own name and phone here, but never their own access.
  if not v_self and not private.may_manage(p_company_id, v_member.role) then
    raise exception 'not_allowed';
  end if;
  if p_person ?| array['role','sections','hide_phones','staff_id'] then
    if v_self then
      raise exception 'not_allowed';
    end if;
    if v_member.turned_off_at is not null then
      raise exception 'member_turned_off';
    end if;
  end if;
  if v_role <> v_member.role and not private.may_manage(p_company_id, v_role) then
    raise exception 'not_allowed';
  end if;
  if p_expected_updated_at is not null and v_member.updated_at <> p_expected_updated_at then
    raise exception 'member_changed';
  end if;

  v_name := case when p_person ? 'name' then regexp_replace(btrim(coalesce(p_person->>'name', '')), '\s+', ' ', 'g') else v_member.full_name end;
  if p_person ? 'name' and char_length(v_name) not between 1 and 80 then
    raise exception 'invalid_name';
  end if;
  v_phone := case when p_person ? 'phone' then nullif(btrim(coalesce(p_person->>'phone', '')), '') else v_member.phone end;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'invalid_phone';
  end if;

  v_staff := v_member.staff_id;
  if (p_person ? 'staff_id' and nullif(p_person->>'staff_id', '')::uuid is distinct from v_staff)
    or (v_role = 'technician' and (v_member.role <> 'technician' or v_staff is null)) then
    v_staff := private.team_staff(
      p_company_id, v_role, coalesce(v_name, ''),
      case when p_person ? 'staff_id' then p_person else p_person || jsonb_build_object('staff_id', v_staff) end,
      p_user_id
    );
  end if;

  update public.company_members m set
    full_name   = v_name,
    phone       = v_phone,
    role        = v_role,
    sections    = case when v_role <> 'office' then null when p_person ? 'sections' then private.clean_sections(v_role, p_person->'sections') else m.sections end,
    hide_phones = v_role = 'technician' and case when p_person ? 'hide_phones' then coalesce((p_person->>'hide_phones')::boolean, false) else m.hide_phones end,
    staff_id    = v_staff,
    updated_at  = clock_timestamp()
  where m.company_id = p_company_id and m.user_id = p_user_id;
  if v_role <> v_member.role then
    -- A new-password link made by an admin must not outlive a change to a role that admins can't manage.
    update private.company_invites i set cancelled_at = now()
    where i.company_id = p_company_id and i.user_id = p_user_id and i.kind = 'password' and i.used_at is null and i.cancelled_at is null;
  end if;
end;
$$;

-- Turns someone's access off. It works at once, also on a phone that is still signed in, because every rule
-- above looks at turned_off_at. Everything they added stays, with their name.
create or replace function public.team_turn_off(p_company_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.company_members%rowtype;
begin
  select * into v_member from public.company_members m where m.company_id = p_company_id and m.user_id = p_user_id for update;
  if not found or p_user_id = (select auth.uid()) or not private.may_manage(p_company_id, v_member.role) then
    raise exception 'not_allowed';
  end if;
  update public.company_members m set turned_off_at = now(), turned_off_by = (select auth.uid()), updated_at = clock_timestamp()
  where m.company_id = p_company_id and m.user_id = p_user_id and m.turned_off_at is null;
  update private.company_invites i set cancelled_at = now()
  where i.company_id = p_company_id and i.user_id = p_user_id and i.kind = 'password' and i.used_at is null and i.cancelled_at is null;
end;
$$;

create or replace function public.team_turn_on(p_company_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.company_members%rowtype;
begin
  perform private.one_at_a_time(p_user_id);
  select * into v_member from public.company_members m where m.company_id = p_company_id and m.user_id = p_user_id for update;
  if not found or not private.may_manage(p_company_id, v_member.role) then
    raise exception 'not_allowed';
  end if;
  if v_member.turned_off_at is null then
    return;
  end if;
  if private.has_company(p_user_id) then
    raise exception 'member_elsewhere';
  end if;
  if v_member.staff_id is not null and exists (
    select 1 from public.company_members m where m.staff_id = v_member.staff_id and m.turned_off_at is null
  ) then
    raise exception 'staff_has_login';
  end if;
  update public.company_members m set turned_off_at = null, turned_off_by = null, updated_at = clock_timestamp()
  where m.company_id = p_company_id and m.user_id = p_user_id;
end;
$$;

-- A link to choose a new password, for someone in the team who forgot theirs. It works once, for 24 hours.
create or replace function public.team_password_link(p_company_id uuid, p_user_id uuid, p_lang text default 'en')
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.company_members%rowtype;
  v_email  text;
  v_invite private.company_invites%rowtype;
begin
  select * into v_member from public.company_members m where m.company_id = p_company_id and m.user_id = p_user_id for update;
  if not found or v_member.turned_off_at is not null or p_user_id = (select auth.uid()) or not private.may_manage(p_company_id, v_member.role) then
    raise exception 'not_allowed';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = p_user_id;

  select * into v_invite from private.company_invites i
  where i.company_id = p_company_id and i.user_id = p_user_id and i.kind = 'password' and i.used_at is null and i.cancelled_at is null and i.expires_at > now()
  order by i.created_at desc limit 1;
  if found then
    return public.team_link(v_invite.id, p_lang);
  end if;
  insert into private.company_invites (company_id, kind, token, name, email, phone, role, user_id, lang, created_by, expires_at)
  values (
    p_company_id, 'password', private.new_token(), left(coalesce(nullif(btrim(v_member.full_name), ''), split_part(v_email, '@', 1), '-'), 80),
    v_email, v_member.phone, v_member.role, p_user_id, case when p_lang = 'ar' then 'ar' else 'en' end, (select auth.uid()), now() + interval '24 hours'
  )
  returning * into v_invite;
  return private.invite_json(v_invite);
end;
$$;

revoke all on function public.team(uuid)                                        from public, anon;
revoke all on function public.team_invite(uuid, jsonb, uuid)                    from public, anon;
revoke all on function public.team_link(uuid, text)                             from public, anon;
revoke all on function public.team_cancel_invite(uuid)                          from public, anon;
revoke all on function public.team_update(uuid, uuid, jsonb, timestamptz)       from public, anon;
revoke all on function public.team_turn_off(uuid, uuid)                         from public, anon;
revoke all on function public.team_turn_on(uuid, uuid)                          from public, anon;
revoke all on function public.team_password_link(uuid, uuid, text)              from public, anon;
grant execute on function public.team(uuid)                                     to authenticated;
grant execute on function public.team_invite(uuid, jsonb, uuid)                 to authenticated;
grant execute on function public.team_link(uuid, text)                          to authenticated;
grant execute on function public.team_cancel_invite(uuid)                       to authenticated;
grant execute on function public.team_update(uuid, uuid, jsonb, timestamptz)    to authenticated;
grant execute on function public.team_turn_off(uuid, uuid)                      to authenticated;
grant execute on function public.team_turn_on(uuid, uuid)                       to authenticated;
grant execute on function public.team_password_link(uuid, uuid, text)           to authenticated;

-- Making a company: only someone who doesn't work in one now.
create or replace function public.create_company(
  p_name      text,
  p_country   text,
  p_currency  text,
  p_full_name text,
  p_phone     text default null,
  p_timezone  text default 'Asia/Kuwait'
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_company uuid;
begin
  if v_user is null then
    raise exception 'not_signed_in';
  end if;

  -- One company per login (stops double clicks creating two companies).
  -- Someone whose access to another company was turned off can start their own.
  perform private.one_at_a_time(v_user);
  if private.has_company(v_user) then
    raise exception 'already_has_company';
  end if;

  insert into public.companies (name, country, currency, timezone, created_by)
  values (btrim(p_name), upper(p_country), upper(p_currency), coalesce(nullif(btrim(p_timezone), ''), 'Asia/Kuwait'), v_user)
  returning id into v_company;

  insert into public.company_members (company_id, user_id, role, full_name, phone)
  values (v_company, v_user, 'owner', nullif(btrim(p_full_name), ''), nullif(btrim(p_phone), ''));

  return v_company;
end;
$$;

-- ---------- Opening a link ----------
-- What the join page shows. Works without signing in, but only for someone who has the link.
create or replace function public.invite_info(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
  v_state  text;
begin
  select * into v_invite from private.company_invites i where i.token = p_token;
  if not found then
    return jsonb_build_object('state', 'unknown');
  end if;
  v_state := case
    when v_invite.used_at is not null then 'used'
    when v_invite.cancelled_at is not null then 'cancelled'
    when v_invite.expires_at <= now() then 'expired'
    else 'open'
  end;
  return jsonb_build_object(
    'state', v_state, 'kind', v_invite.kind, 'lang', v_invite.lang,
    'company', (select c.name from public.companies c where c.id = v_invite.company_id),
    'invited_by', (select m.full_name from public.company_members m where m.company_id = v_invite.company_id and m.user_id = v_invite.created_by)
  ) || case when v_state = 'open'
    then jsonb_build_object('name', v_invite.name, 'email', v_invite.email, 'role', v_invite.role)
    else '{}'::jsonb end;
end;
$$;

-- Joining: the link is used up and the person becomes a member. Used by the two functions below.
create or replace function private.use_invite(p_token text, p_user_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
  v_email  text;
  v_staff  uuid;
begin
  perform private.one_at_a_time(p_user_id);
  select * into v_invite from private.company_invites i where i.token = p_token and i.kind = 'invite' for update;
  if not found then
    raise exception 'invite_unknown';
  end if;
  if v_invite.used_at is not null then
    -- The same person again (the answer to the first try got lost): fine.
    if v_invite.used_by = p_user_id and exists (
      select 1 from public.company_members m where m.company_id = v_invite.company_id and m.user_id = p_user_id and m.turned_off_at is null
    ) then
      return v_invite.company_id;
    end if;
    raise exception 'invite_used';
  end if;
  if v_invite.cancelled_at is not null then
    raise exception 'invite_cancelled';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = p_user_id;
  if v_invite.email is not null and v_invite.email is distinct from v_email then
    raise exception 'invite_other_email';
  end if;
  if private.has_company(p_user_id) then
    raise exception 'already_has_company';
  end if;

  -- The staff list person of this login. Someone else got it in the meantime: join without it.
  v_staff := v_invite.staff_id;
  if v_staff is not null and exists (select 1 from public.company_members m where m.staff_id = v_staff and m.turned_off_at is null) then
    if v_invite.role = 'technician' then
      raise exception 'staff_has_login';
    end if;
    v_staff := null;
  end if;

  insert into public.company_members (company_id, user_id, role, full_name, phone, staff_id, sections, hide_phones)
  values (v_invite.company_id, p_user_id, v_invite.role, v_invite.name, v_invite.phone, v_staff, v_invite.sections, v_invite.hide_phones)
  -- Someone who worked here before and was turned off comes back with what the new invitation says.
  on conflict (company_id, user_id) do update set
    role = excluded.role, full_name = excluded.full_name, phone = coalesce(excluded.phone, public.company_members.phone),
    staff_id = excluded.staff_id, sections = excluded.sections, hide_phones = excluded.hide_phones,
    turned_off_at = null, turned_off_by = null, updated_at = clock_timestamp()
  where public.company_members.role <> 'owner';
  if not found then
    raise exception 'not_allowed';
  end if;
  update private.company_invites i set used_at = now(), used_by = p_user_id where i.id = v_invite.id;
  return v_invite.company_id;
end;
$$;

-- For someone who already has a login (they signed up before, or left another company).
create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in';
  end if;
  return private.use_invite(p_token, (select auth.uid()));
end;
$$;

revoke all on function public.invite_info(text)   from public;
revoke all on function public.accept_invite(text) from public, anon;
-- service_role is the Edge Function "team": it reads the link again before it makes a login.
grant execute on function public.invite_info(text)   to anon, authenticated, service_role;
grant execute on function public.accept_invite(text) to authenticated;

-- ---------- Only for the Edge Function "team" ----------
-- It makes the login and changes the password with Supabase's own admin tools, which a browser can never use.
-- For someone new: the login was just made, now it joins the company.
create or replace function public.invite_join(p_token text, p_user_id uuid)
returns uuid
language sql security definer
set search_path = ''
as $$
  select private.use_invite(p_token, p_user_id);
$$;

-- Someone signed up with this email before, but never confirmed it and never got in. That empty login would be in the
-- way when they open their invitation, so the Edge Function replaces it. Null for every login that was ever used.
create or replace function public.unused_login(p_email text)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select u.id from auth.users u
  where lower(u.email) = lower(btrim(p_email))
    and u.email_confirmed_at is null and u.last_sign_in_at is null
    and not exists (select 1 from public.company_members m where m.user_id = u.id)
    and not exists (select 1 from public.companies c where c.created_by = u.id)
  limit 1;
$$;

-- A new-password link is used up before the password changes, so it can't work twice. Returns whose password it is.
create or replace function public.password_link_take(p_token text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
begin
  select * into v_invite from private.company_invites i where i.token = p_token and i.kind = 'password' for update;
  if not found then
    raise exception 'invite_unknown';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used';
  end if;
  if v_invite.cancelled_at is not null then
    raise exception 'invite_cancelled';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;
  -- Still in the team, and still with the same role as when the link was made.
  if not exists (
    select 1 from public.company_members m
    where m.company_id = v_invite.company_id and m.user_id = v_invite.user_id and m.turned_off_at is null and m.role = v_invite.role
  ) then
    raise exception 'invite_cancelled';
  end if;
  update private.company_invites i set used_at = now(), used_by = v_invite.user_id where i.id = v_invite.id;
  return v_invite.user_id;
end;
$$;

-- The password could not be changed after all (too weak, for example): the link works again.
create or replace function public.password_link_give_back(p_token text)
returns void
language sql security definer
set search_path = ''
as $$
  update private.company_invites i set used_at = null, used_by = null where i.token = p_token and i.kind = 'password';
$$;

-- Was the email sent? Then the Team page shows when. If not, it doesn't count and can be tried again at once.
create or replace function public.team_email_done(p_invite_id uuid, p_sent boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_sent then
    update private.company_invites i set emailed_at = now() where i.id = p_invite_id;
  else
    delete from private.sent_emails s where s.id = (select max(x.id) from private.sent_emails x where x.invite_id = p_invite_id);
  end if;
end;
$$;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.invite_join(text, uuid)', 'public.unused_login(text)', 'public.password_link_take(text)',
    'public.password_link_give_back(text)', 'public.team_email_done(uuid, boolean)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- What the email needs. The Edge Function asks this as the person who pressed "Send", so it is refused for
-- everyone who may not invite. At most one email a minute for one link, and 40 a day for a company.
create or replace function public.team_email(p_invite_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invite private.company_invites%rowtype;
begin
  select * into v_invite from private.company_invites i where i.id = p_invite_id for update;
  if not found or not private.may_manage(v_invite.company_id, v_invite.role) then
    raise exception 'not_allowed';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used';
  end if;
  if v_invite.cancelled_at is not null then
    raise exception 'invite_cancelled';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;
  if v_invite.email is null then
    raise exception 'invalid_email';
  end if;
  if exists (select 1 from private.sent_emails s where s.invite_id = v_invite.id and s.sent_at > now() - interval '1 minute') then
    raise exception 'email_too_soon';
  end if;
  perform 1 from public.companies c where c.id = v_invite.company_id for update;
  if (select count(*) from private.sent_emails s where s.company_id = v_invite.company_id and s.sent_at > now() - interval '24 hours') >= 40 then
    raise exception 'email_limit';
  end if;
  insert into private.sent_emails (company_id, invite_id) values (v_invite.company_id, v_invite.id);
  return jsonb_build_object(
    'kind', v_invite.kind, 'to', v_invite.email, 'name', v_invite.name, 'role', v_invite.role, 'lang', v_invite.lang, 'token', v_invite.token,
    'expires_at', v_invite.expires_at, 'timezone', (select c.timezone from public.companies c where c.id = v_invite.company_id),
    'company', (select c.name from public.companies c where c.id = v_invite.company_id),
    'sender', (select m.full_name from public.company_members m where m.company_id = v_invite.company_id and m.user_id = (select auth.uid())),
    'sender_email', (select u.email from auth.users u where u.id = (select auth.uid()))
  );
end;
$$;
revoke all on function public.team_email(uuid) from public, anon;
grant execute on function public.team_email(uuid) to authenticated;

-- ---------- These are only used inside the database ----------
do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'private.added_by(uuid, uuid)', 'private.customers_before_write()', 'private.jobs_before_write()', 'private.leads_before_write()',
    'private.staff_before_write()', 'private.company_options_before_write()', 'private.parts_before_write()',
    'private.jobs_dispatch_check()', 'private.jobs_parts_price()', 'private.job_parts_before_write()', 'private.job_parts_after_write()',
    'private.leads_check_options()', 'private.only_admins(uuid)', 'private.lead_got_job(uuid, uuid, uuid)',
    'private.one_at_a_time(uuid)', 'private.has_company(uuid)', 'private.new_token()', 'private.clean_sections(text, jsonb)',
    'private.may_manage(uuid, text)', 'private.invite_json(private.company_invites)', 'private.team_staff(uuid, text, text, jsonb, uuid)',
    'private.use_invite(text, uuid)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- save_job runs with the person's own rights and needs this one.
  grant execute on function private.lead_got_job(uuid, uuid, uuid) to authenticated;
end;
$$;

-- Tell the API about the changes straight away.
notify pgrst, 'reload schema';
