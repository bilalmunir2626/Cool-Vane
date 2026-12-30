-- =====================================================================
-- HVAC app: Expenses
-- Run AFTER 12_payroll.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- What it adds:
-- 1) public.expenses: one row for everything you pay for besides parts and salaries
--    (rent, fuel, ads, visas...), with the day it was paid.
-- 2) Your own expense categories, saved in the same list as your own lead sources and services.
--
-- How the money stays right:
-- * An expense comes off the profit of the company month its date belongs to. Dated last month,
--   last month's profit goes down, not this month's. When your month starts on the 26th,
--   28 November belongs to December.
-- * A date that has not arrived yet comes off on that day, not before.
-- * No profit is stored in the database. The app works every month out from these rows, so after
--   changing a date or an amount, or deleting an expense, every month is right again by itself.
-- * Salaries (12_payroll.sql) and parts (11_parts.sql) come off in their own sections.
--   Entering them here too would take them off twice.
--
-- Who can do what:
-- * Owner, admin and office staff: see, add and change expenses.
-- * Only the owner or an admin: delete one.
-- * Technicians get nothing from this table, not even by going around the app.
-- =====================================================================

-- ---------- Your own expense categories ----------
-- company_options only allowed lead sources and services. Now expense categories too.
do $$
declare
  v_name text;
begin
  if not exists (select 1 from pg_constraint where conname = 'company_options_kind_ok' and conrelid = 'public.company_options'::regclass) then
    for v_name in
      select c.conname from pg_constraint c
      where c.conrelid = 'public.company_options'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kind%'
    loop
      execute format('alter table public.company_options drop constraint %I', v_name);
    end loop;
    alter table public.company_options add constraint company_options_kind_ok check (kind in ('lead_source','service','expense_category'));
  end if;
end;
$$;

-- ---------- Expenses ----------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  -- The day it was paid, in the company's time zone. This day decides which month's profit goes down.
  spent_on    date not null check (spent_on >= date '2000-01-01'),
  amount      numeric(14,3) not null check (amount > 0 and amount <= 99999999999),
  -- A built-in category ('rent') or the id of one of your own.
  category    text not null,
  -- Only for marketing: the lead source the money was spent on, to see later what a lead from there costs.
  lead_source text,
  paid_to     text check (paid_to is null or char_length(paid_to) between 1 and 120),
  note        text check (note is null or char_length(note) between 1 and 300),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists expenses_company_day_idx on public.expenses (company_id, spent_on);

-- Is this a category of this company?
create or replace function private.expense_category_ok(p_company_id uuid, p_value text)
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(
    p_value in ('rent','fuel','vehicles','tools','marketing','government','utilities','telecom','insurance','software','subcontractors','other')
    or exists (
      select 1 from public.company_options o
      where o.id::text = p_value and o.company_id = p_company_id and o.kind = 'expense_category'
    ), false);
$$;
revoke all on function private.expense_category_ok(uuid, text) from public, anon, authenticated;

-- Checks every rule again, whatever the app sends.
create or replace function private.expenses_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_decimals integer;
  v_today    date;
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    -- An expense never moves to another company, and who added it stays as it was
    -- (or becomes empty, when that person's account is deleted).
    new.id := old.id;
    new.company_id := old.company_id;
    new.created_by := case when new.created_by is null then null else old.created_by end;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  new.paid_to := nullif(regexp_replace(btrim(coalesce(new.paid_to, '')), '\s+', ' ', 'g'), '');
  new.note := nullif(regexp_replace(coalesce(new.note, ''), '^\s+|\s+$', '', 'g'), '');

  select private.currency_decimals(c.currency), (now() at time zone c.timezone)::date
    into v_decimals, v_today
    from public.companies c where c.id = new.company_id;

  -- Only what is new or changed is checked. An amount that was fine when it was saved stays fine,
  -- also when the company changes to a currency with fewer decimals later.
  -- More than nothing, and no more decimals than the currency has:
  if (tg_op = 'INSERT' or new.amount is distinct from old.amount)
    and (new.amount is null or not (new.amount > 0 and new.amount <= 99999999999) or new.amount <> round(new.amount, coalesce(v_decimals, 3))) then
    raise exception 'invalid_amount' using hint = 'amount';
  end if;
  -- A year ahead is plenty (for example a cheque with a later date). Further away is a typing mistake.
  if (tg_op = 'INSERT' or new.spent_on is distinct from old.spent_on)
    and (new.spent_on is null or new.spent_on < date '2000-01-01' or new.spent_on > coalesce(v_today, current_date) + 367) then
    raise exception 'invalid_date' using hint = 'spent_on';
  end if;
  if not private.expense_category_ok(new.company_id, new.category) then
    raise exception 'invalid_option' using hint = 'category';
  end if;
  if new.category <> 'marketing' then
    new.lead_source := null;
  elsif not private.option_ok(new.company_id, 'lead_source', new.lead_source) then
    raise exception 'invalid_option' using hint = 'lead_source';
  end if;
  return new;
end;
$$;
revoke all on function private.expenses_before_write() from public, anon, authenticated;

drop trigger if exists expenses_before_write on public.expenses;
create trigger expenses_before_write
  before insert or update on public.expenses
  for each row execute function private.expenses_before_write();

-- ---------- Who can do what ----------
alter table public.expenses enable row level security;

drop policy if exists "office can read expenses" on public.expenses;
create policy "office can read expenses"
  on public.expenses for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "office can add expenses" on public.expenses;
create policy "office can add expenses"
  on public.expenses for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "office can edit expenses" on public.expenses;
create policy "office can edit expenses"
  on public.expenses for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "owner or admin can delete expenses" on public.expenses;
create policy "owner or admin can delete expenses"
  on public.expenses for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

revoke all on public.expenses from anon, authenticated;
grant select, delete on public.expenses to authenticated;
grant insert (id, company_id, spent_on, amount, category, lead_source, paid_to, note) on public.expenses to authenticated;
grant update (spent_on, amount, category, lead_source, paid_to, note) on public.expenses to authenticated;

-- Tell the API about the new table straight away.
notify pgrst, 'reload schema';
