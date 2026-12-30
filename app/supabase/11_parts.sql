-- =====================================================================
-- HVAC app: Parts list and stock
-- Run AFTER 10_invoice_extras.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- What it adds:
-- 1) public.parts: your parts list (name, code, unit, what one costs you, selling price).
-- 2) public.part_moves: stock records. Starting stock, stock bought, stock taken out
--    without a job (sold over the counter, damaged, lost) and count corrections.
-- 3) Parts on a job can be picked from the list, each with its cost AND the price the
--    customer pays for it (job_parts.part_id, unit_price). The job's charge is then
--    your service charge + the parts' prices.
-- 4) Parts can be sold on an invoice made without a job (over the counter):
--    invoice_lines.part_id, with the part's cost kept on the line.
-- 5) public.parts_stock: each part with its stock worked out by the database.
--
-- How the money stays right (nothing is counted twice):
-- * Buying stock is NOT an expense. A part only costs you when it is used:
--   - on a job: its cost is in that job's parts cost, counted when the job is Done (as before);
--   - sold on an invoice without a job: its cost counts on the invoice day
--     (only when that invoice counts in profit, the same as its revenue);
--   - taken out without a job (damaged, lost): its cost counts on the day it was taken out.
-- * What the customer pays for parts is part of the revenue that is already counted:
--   the job's charge (it includes the parts' prices) or the invoice amount. Never added twice.
--   Example: a part costs you 50 and you charge 100. Revenue +100, parts cost +50, profit +50.
-- * The cost on a job line or invoice line is kept as it was when the line was saved.
--   Changing the cost in the parts list later never changes old jobs, invoices or months.
-- * A count correction only fixes the number on the shelf. It never changes profit.
--
-- How stock is worked out (never typed in, so it can't drift):
--   in stock = starting stock + bought - taken out +/- corrections - used on Done jobs
--              - sold on invoices without a job (not void)
--   reserved = on jobs that are Scheduled or In progress (not taken off the shelf yet)
--   A Cancelled job or a void invoice uses nothing, so its parts go back into stock by themselves.
--
-- Who can do what:
-- * Owner, admin and office staff: see the parts list, add and edit parts, add stock.
-- * Only the owner or an admin: delete a part that was never used on a job, delete a stock record.
-- * Technicians can't see the parts list or its costs.
-- =====================================================================

-- ---------- Parts list ----------
create table if not exists public.parts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  code        text check (code is null or char_length(code) between 1 and 40),
  unit        text not null default 'piece'
              check (unit in ('piece','set','box','pack','roll','meter','kg','liter')),
  -- What one costs you, and (optional) what you charge the customer for one.
  unit_cost   numeric(14,3) not null default 0 check (unit_cost >= 0 and unit_cost <= 99999999999),
  sell_price  numeric(14,3) check (sell_price is null or (sell_price >= 0 and sell_price <= 99999999999)),
  -- Off for things you don't count (e.g. small consumables): then no stock is kept.
  track_stock boolean not null default true,
  -- Warn when stock is at or below this number (optional).
  low_at      numeric(12,2) check (low_at is null or (low_at >= 0 and low_at <= 99999999)),
  -- Archived parts are hidden from the job form but stay on old jobs.
  active      boolean not null default true,
  notes       text check (notes is null or char_length(notes) <= 1000),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists parts_company_name_key on public.parts (company_id, lower(btrim(name)));
create unique index if not exists parts_company_code_key on public.parts (company_id, lower(code)) where code is not null;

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
    new.created_by := old.created_by;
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
revoke all on function private.parts_before_write() from public, anon, authenticated;

drop trigger if exists parts_before_write on public.parts;
create trigger parts_before_write
  before insert or update on public.parts
  for each row execute function private.parts_before_write();

-- A part that is on any job or invoice is kept (archive it instead), so old records always show it.
create or replace function private.parts_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (exists (select 1 from public.job_parts jp where jp.part_id = old.id)
      or exists (select 1 from public.invoice_lines il where il.part_id = old.id))
     -- When a whole company is removed, its parts go with it.
     and exists (select 1 from public.companies c where c.id = old.company_id) then
    raise exception 'part_in_use' using hint = 'This part is on jobs or invoices. Archive it instead.';
  end if;
  return old;
end;
$$;
revoke all on function private.parts_before_delete() from public, anon, authenticated;

drop trigger if exists parts_before_delete on public.parts;
create trigger parts_before_delete
  before delete on public.parts
  for each row execute function private.parts_before_delete();

-- ---------- Stock records ----------
-- quantity: + for starting stock and stock bought, - for stock taken out, +/- for a count correction.
-- unit_cost: price paid for one (bought), or the part's cost at that moment (starting stock, taken out).
-- cost: quantity x unit cost, rounded to the currency. Only "taken out" (kind 'out') counts in profit.
create table if not exists public.part_moves (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  part_id     uuid not null references public.parts(id) on delete cascade,
  kind        text not null check (kind in ('opening','in','out','adjust')),
  quantity    numeric(12,2) not null check (quantity <> 0 and abs(quantity) <= 99999999),
  unit_cost   numeric(14,3) check (unit_cost is null or unit_cost >= 0),
  cost        numeric(14,3) check (cost is null or cost >= 0),
  supplier    text check (supplier is null or char_length(supplier) <= 120),
  note        text check (note is null or char_length(note) <= 300),
  -- The company's own day.
  moved_on    date not null,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint part_moves_sign_ok check (
    (kind in ('opening','in') and quantity > 0) or (kind = 'out' and quantity < 0) or kind = 'adjust'
  )
);
create index if not exists part_moves_part_idx on public.part_moves (part_id, moved_on);
create index if not exists part_moves_company_day_idx on public.part_moves (company_id, moved_on);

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
  if not found or not private.has_role(v_part.company_id, array['owner','admin','office']) then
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
revoke all on function private.part_moves_before_insert() from public, anon, authenticated;

drop trigger if exists part_moves_before_insert on public.part_moves;
create trigger part_moves_before_insert
  before insert on public.part_moves
  for each row execute function private.part_moves_before_insert();

-- ---------- Parts on a job can come from the list ----------
-- The job line keeps its own name, cost and price (as they were when saved).
-- unit_price: what the customer pays for one (empty = included in the service charge).
alter table public.job_parts add column if not exists part_id uuid references public.parts(id);
alter table public.job_parts add column if not exists unit_price numeric(14,3) check (unit_price is null or unit_price >= 0);
alter table public.job_parts add column if not exists price_total numeric(14,3) not null default 0;
create index if not exists job_parts_part_idx on public.job_parts (part_id) where part_id is not null;

-- What the customer pays for the job's parts (part of the job's charge, never added on top).
alter table public.jobs add column if not exists parts_price numeric(14,3) not null default 0;
-- What those priced parts cost you (parts with no price are inside the service charge and not counted here).
-- parts_price - parts_sold_cost = profit from selling parts on this job.
alter table public.jobs add column if not exists parts_sold_cost numeric(14,3) not null default 0;

-- Same check as before, plus: a part from the list must be this company's own, and the price is worked out.
create or replace function private.job_parts_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_currency text;
  v_decimals integer;
begin
  select j.company_id, c.currency into new.company_id, v_currency
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = new.job_id;
  if new.company_id is null then
    raise exception 'job_not_found';
  end if;
  if new.part_id is not null and not exists (
    select 1 from public.parts p where p.id = new.part_id and p.company_id = new.company_id
  ) then
    raise exception 'part_not_found';
  end if;
  v_decimals := private.currency_decimals(v_currency);
  if new.unit_price is not null and new.unit_price <> round(new.unit_price, v_decimals) then
    raise exception 'invalid_amount' using hint = 'unit_price';
  end if;
  new.name := btrim(new.name);
  -- Line totals, rounded to the currency's decimals (the same rule the app uses).
  new.total_cost := round(new.quantity * new.unit_cost, v_decimals);
  new.price_total := coalesce(round(new.quantity * new.unit_price, v_decimals), 0);
  return new;
end;
$$;

-- Runs on every job save, after the other job checks (triggers run in name order).
-- The parts' price is part of the job's charge, so it can never be more than the charge.
create or replace function private.jobs_parts_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select coalesce(sum(p.price_total), 0),
         coalesce(sum(p.total_cost) filter (where p.unit_price is not null), 0)
    into new.parts_price, new.parts_sold_cost
  from public.job_parts p where p.job_id = new.id;
  -- (A charge below zero is refused by the table's own check, with its own message.)
  if new.charge >= 0 and new.parts_price > new.charge then
    raise exception 'parts_price_above_charge';
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_parts_price on public.jobs;
create trigger jobs_parts_price
  before insert or update on public.jobs
  for each row execute function private.jobs_parts_price();

-- ---------- Parts sold on an invoice without a job ----------
-- unit_cost: the part's cost when the line was first saved (kept when the invoice is edited).
alter table public.invoice_lines add column if not exists part_id uuid references public.parts(id);
alter table public.invoice_lines add column if not exists unit_cost numeric(14,3) check (unit_cost is null or unit_cost >= 0);
alter table public.invoice_lines add column if not exists cost_total numeric(14,3) not null default 0;
create index if not exists invoice_lines_part_idx on public.invoice_lines (part_id) where part_id is not null;
-- Per invoice: what its parts sold for (inside the amount) and what they cost you.
alter table public.invoices add column if not exists parts_sales numeric(14,3) not null default 0;
alter table public.invoices add column if not exists parts_cost numeric(14,3) not null default 0;

-- ---------- Security rules ----------
alter table public.parts      enable row level security;
alter table public.part_moves enable row level security;

drop policy if exists "office can read parts" on public.parts;
create policy "office can read parts" on public.parts for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can add parts" on public.parts;
create policy "office can add parts" on public.parts for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can edit parts" on public.parts;
create policy "office can edit parts" on public.parts for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "owner or admin can delete parts" on public.parts;
create policy "owner or admin can delete parts" on public.parts for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

drop policy if exists "office can read stock" on public.part_moves;
create policy "office can read stock" on public.part_moves for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can add stock" on public.part_moves;
create policy "office can add stock" on public.part_moves for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "owner or admin can delete stock" on public.part_moves;
create policy "owner or admin can delete stock" on public.part_moves for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

-- Stock records are never edited: delete a wrong one and add it again.
revoke all on public.parts      from anon, authenticated;
revoke all on public.part_moves from anon, authenticated;
grant select, insert, update, delete on public.parts to authenticated;
grant select, insert, delete on public.part_moves to authenticated;

-- ---------- Each part with its stock ----------
-- Runs with the reader's own permissions, so the security rules above apply.
create or replace view public.parts_stock with (security_invoker = true) as
select
  p.id, p.company_id, p.name, p.code, p.unit, p.unit_cost, p.sell_price, p.track_stock, p.low_at,
  p.active, p.notes, p.created_at, p.updated_at,
  coalesce(m.qty, 0) - coalesce(u.done_qty, 0) - coalesce(s.sold_qty, 0) as in_stock,
  coalesce(u.open_qty, 0) as reserved,
  coalesce(u.done_qty, 0) + coalesce(s.sold_qty, 0) as used,
  coalesce(u.lines, 0)::integer as job_lines,
  coalesce(s.lines, 0)::integer as sale_lines
from public.parts p
left join lateral (
  select sum(pm.quantity) as qty from public.part_moves pm where pm.part_id = p.id
) m on true
left join lateral (
  select
    sum(jp.quantity) filter (where j.status = 'completed') as done_qty,
    sum(jp.quantity) filter (where j.status in ('scheduled','in_progress')) as open_qty,
    count(*) as lines
  from public.job_parts jp join public.jobs j on j.id = jp.job_id
  where jp.part_id = p.id
) u on true
left join lateral (
  select
    sum(il.quantity) filter (where i.status = 'issued') as sold_qty,
    count(*) as lines
  from public.invoice_lines il join public.invoices i on i.id = il.invoice_id
  where il.part_id = p.id and i.job_id is null
) s on true;

revoke all on public.parts_stock from anon, authenticated;
grant select on public.parts_stock to authenticated;

-- ---------- Add or edit a part in one step ----------
-- p_part: { name, code, unit, unit_cost, sell_price, track_stock, low_at, notes }
-- p_opening (new parts only): how many you have now. Saved as the starting stock.
-- Either all of it is saved or nothing is.
create or replace function public.save_part(
  p_company_id uuid,
  p_part_id    uuid,
  p_part       jsonb,
  p_opening    numeric default null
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
  if (select auth.uid()) is null or not private.has_role(p_company_id, array['owner','admin','office']) then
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
    returning id into v_id;
    if v_id is null then
      raise exception 'not_allowed';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_part(uuid, uuid, jsonb, numeric) from public, anon;
grant execute on function public.save_part(uuid, uuid, jsonb, numeric) to authenticated;

-- ---------- Add stock, take stock out, or correct the count ----------
-- p_kind 'in':    p_quantity bought, p_unit_cost paid for one. p_set_cost true = use it as the part's cost from now on.
-- p_kind 'out':   p_quantity taken out without a job (sold over the counter, damaged, lost).
--                 Its cost (the part's cost now) comes off the profit of p_moved_on's month.
-- p_kind 'count': p_quantity = how many are on the shelf now. The difference is saved as a
--                 correction (no money). Returns null when the stock already matches.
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
  if not found or (select auth.uid()) is null or not private.has_role(v_part.company_id, array['owner','admin','office']) then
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
revoke all on function public.record_stock(uuid, text, numeric, numeric, date, text, text, boolean) from public, anon;
grant execute on function public.record_stock(uuid, text, numeric, numeric, date, text, text, boolean) to authenticated;

-- ---------- Create or edit an invoice (lines can now be parts from your list) ----------
-- Same as in 10_invoice_extras.sql. On an invoice without a job, each line can also carry
-- part_id (a part from your parts list): the part leaves stock and its cost is kept on the line,
-- so profit = what the customer paid - what the part cost you.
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
  if (select auth.uid()) is null or not private.has_role(p_company_id, array['owner','admin','office']) then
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
revoke all on function public.save_invoice(uuid, uuid, uuid, jsonb, jsonb, timestamptz, uuid, jsonb) from public, anon;
grant execute on function public.save_invoice(uuid, uuid, uuid, jsonb, jsonb, timestamptz, uuid, jsonb) to authenticated;

-- ---------- Save a job in one step (parts can now come from the list) ----------
-- Same as before; each part line can also carry part_id (a part from your list) and
-- unit_price (what the customer pays for one). p_job.charge is the full charge:
-- service charge + the parts' prices.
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

-- Tell the API about the new tables and columns straight away.
notify pgrst, 'reload schema';
