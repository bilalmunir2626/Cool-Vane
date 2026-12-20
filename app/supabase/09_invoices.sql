-- =====================================================================
-- HVAC app: Invoices and payments
-- Run AFTER 08_dispatch.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- How the money stays right (nothing is counted twice):
-- * Revenue and profit still come ONLY from jobs marked Done (the job's charge).
--   An invoice does not add revenue. It is the bill for one Done job.
-- * The invoice amount before VAT is always the same as its job's charge.
--   Saving an invoice sets the job's charge to the invoice amount, and while a job
--   has an invoice its charge, status and customer can't be changed from the job.
--   To change them: edit the invoice, or void it first.
-- * VAT is added on top of the invoice amount. VAT is not your revenue, so it is
--   never counted in profit.
-- * Payments only say how much the customer has paid. Unpaid = total - paid.
--
-- Rules:
-- * Only Done jobs can be invoiced, and a job has at most one active invoice.
-- * Invoice numbers count up per company (INV-0001, INV-0002...) and are never reused.
-- * Invoices are never deleted. A wrong invoice is voided: it keeps its number
--   (so there are no gaps) and its job can be invoiced again.
-- * A payment can't be more than what is still unpaid. To fix a wrong payment,
--   delete it and add it again.
--
-- Who can do what:
-- * Owner, admin and office staff: see invoices, create and edit them, add payments.
-- * Only the owner or an admin: void an invoice, delete a payment.
-- * Technicians can't see invoices or payments at all.
-- =====================================================================

-- ---------- Invoice details of the company (Settings > Invoices) ----------
alter table public.companies add column if not exists vat_rate numeric(5,2) not null default 0 check (vat_rate >= 0 and vat_rate <= 50);
alter table public.companies add column if not exists vat_number text check (vat_number is null or char_length(vat_number) <= 30);
alter table public.companies add column if not exists invoice_address text check (invoice_address is null or char_length(invoice_address) <= 300);
alter table public.companies add column if not exists invoice_phone text check (invoice_phone is null or char_length(invoice_phone) <= 60);
alter table public.companies add column if not exists invoice_email text check (invoice_email is null or char_length(invoice_email) <= 120);
alter table public.companies add column if not exists payment_days integer not null default 0 check (payment_days between 0 and 365);
alter table public.companies add column if not exists invoice_footer text check (invoice_footer is null or char_length(invoice_footer) <= 1000);

-- ---------- Invoices ----------
create table if not exists public.invoices (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  number        integer not null,
  job_id        uuid not null references public.jobs(id),
  customer_id   uuid not null references public.customers(id),
  status        text not null default 'issued' check (status in ('issued','void')),
  -- Calendar days in the company's own time zone.
  issued_on     date not null,
  due_on        date not null,
  -- Who the invoice is for, as printed on it.
  bill_name     text not null check (char_length(btrim(bill_name)) between 1 and 120),
  bill_phone    text check (bill_phone is null or char_length(bill_phone) <= 40),
  bill_address  text check (bill_address is null or char_length(bill_address) <= 500),
  -- Your company details as they were when the invoice was saved (name, address, VAT number, footer...).
  seller        jsonb not null default '{}'::jsonb,
  -- Money in the company currency. Worked out by the database, never typed in directly.
  subtotal      numeric(14,3) not null default 0 check (subtotal >= 0),
  vat_rate      numeric(5,2)  not null default 0 check (vat_rate >= 0 and vat_rate <= 50),
  vat_amount    numeric(14,3) not null default 0 check (vat_amount >= 0),
  total         numeric(14,3) not null default 0 check (total >= 0),
  paid_amount   numeric(14,3) not null default 0 check (paid_amount >= 0),
  notes         text check (notes is null or char_length(notes) <= 1000),
  void_reason   text check (void_reason is null or char_length(void_reason) <= 300),
  voided_at     timestamptz,
  voided_by     uuid references auth.users(id) on delete set null,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, number),
  constraint invoices_due_after_issue check (due_on >= issued_on),
  constraint invoices_paid_not_above_total check (paid_amount <= total),
  constraint invoices_total_adds_up check (total = subtotal + vat_amount)
);
-- One active invoice per job (a voided one doesn't count).
create unique index if not exists invoices_one_per_job on public.invoices (job_id) where status = 'issued';
create index if not exists invoices_company_issued_idx on public.invoices (company_id, issued_on);
create index if not exists invoices_customer_idx on public.invoices (customer_id);

create table if not exists public.invoice_lines (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  description  text not null check (char_length(btrim(description)) between 1 and 300),
  quantity     numeric(10,2) not null check (quantity > 0),
  unit_price   numeric(14,3) not null check (unit_price >= 0),
  line_total   numeric(14,3) not null check (line_total >= 0),
  position     integer not null default 0
);
create index if not exists invoice_lines_invoice_idx on public.invoice_lines (invoice_id, position);

create table if not exists public.invoice_payments (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  amount       numeric(14,3) not null check (amount > 0),
  paid_on      date not null,
  method       text not null default 'cash' check (method in ('cash','card','transfer','cheque','link','other')),
  reference    text check (reference is null or char_length(reference) <= 120),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists invoice_payments_invoice_idx on public.invoice_payments (invoice_id, paid_on);
create index if not exists invoice_payments_company_day_idx on public.invoice_payments (company_id, paid_on);

-- Invoice numbers never repeat: each company has its own counter.
create table if not exists private.invoice_counters (
  company_id  uuid primary key references public.companies(id) on delete cascade,
  last_number integer not null default 0
);
revoke all on private.invoice_counters from public, anon, authenticated;

create or replace function private.next_invoice_number(p_company_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  insert into private.invoice_counters (company_id, last_number)
  values (p_company_id, coalesce((select max(i.number) from public.invoices i where i.company_id = p_company_id), 0) + 1)
  on conflict (company_id) do update set last_number = private.invoice_counters.last_number + 1
  returning last_number into v_number;
  return v_number;
end;
$$;
revoke all on function private.next_invoice_number(uuid) from public, anon, authenticated;

-- ---------- Security rules ----------
alter table public.invoices         enable row level security;
alter table public.invoice_lines    enable row level security;
alter table public.invoice_payments enable row level security;

drop policy if exists "office can read invoices" on public.invoices;
create policy "office can read invoices" on public.invoices for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can read invoice lines" on public.invoice_lines;
create policy "office can read invoice lines" on public.invoice_lines for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "office can read payments" on public.invoice_payments;
create policy "office can read payments" on public.invoice_payments for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "office can add payments" on public.invoice_payments;
create policy "office can add payments" on public.invoice_payments for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));
drop policy if exists "owner or admin can delete payments" on public.invoice_payments;
create policy "owner or admin can delete payments" on public.invoice_payments for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

-- Invoices and their lines are only written by save_invoice and void_invoice below,
-- which check everything first. Nobody can write them directly.
revoke all on public.invoices         from anon, authenticated;
revoke all on public.invoice_lines    from anon, authenticated;
revoke all on public.invoice_payments from anon, authenticated;
grant select on public.invoices      to authenticated;
grant select on public.invoice_lines to authenticated;
grant select, insert, delete on public.invoice_payments to authenticated;

-- ---------- Payments: checked before saving, and the invoice's "paid" kept right ----------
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
  if v_company is null or not private.has_role(v_company, array['owner','admin','office']) then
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
revoke all on function private.invoice_payments_before_insert() from public, anon, authenticated;

create or replace function private.invoice_payments_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice uuid := coalesce(new.invoice_id, old.invoice_id);
begin
  update public.invoices i set
    paid_amount = (select coalesce(sum(p.amount), 0) from public.invoice_payments p where p.invoice_id = v_invoice),
    updated_at = now()
  where i.id = v_invoice;
  return null;
end;
$$;
revoke all on function private.invoice_payments_after_write() from public, anon, authenticated;

drop trigger if exists invoice_payments_before_insert on public.invoice_payments;
create trigger invoice_payments_before_insert
  before insert on public.invoice_payments
  for each row execute function private.invoice_payments_before_insert();

drop trigger if exists invoice_payments_after_write on public.invoice_payments;
create trigger invoice_payments_after_write
  after insert or delete on public.invoice_payments
  for each row execute function private.invoice_payments_after_write();

-- ---------- A job with an invoice keeps the same charge, status and customer ----------
-- Runs on every job save, after the other job checks (triggers run in name order).
create or replace function private.jobs_invoice_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subtotal numeric;
begin
  select i.subtotal into v_subtotal
  from public.invoices i
  where i.job_id = old.id and i.status = 'issued';
  if not found then
    return new;
  end if;
  if new.status <> 'completed' then
    raise exception 'job_invoiced' using hint = 'status';
  end if;
  if new.customer_id <> old.customer_id then
    raise exception 'job_invoiced' using hint = 'customer';
  end if;
  if new.charge <> v_subtotal then
    raise exception 'job_invoiced' using hint = 'charge';
  end if;
  return new;
end;
$$;
revoke all on function private.jobs_invoice_guard() from public, anon, authenticated;

drop trigger if exists jobs_invoice_guard on public.jobs;
create trigger jobs_invoice_guard
  before update on public.jobs
  for each row execute function private.jobs_invoice_guard();

-- ---------- Create or edit an invoice in one step ----------
-- p_invoice: { issued_on, due_on, bill_name, bill_address, notes }
-- p_lines:   [{ description, quantity, unit_price }, ...]  (1 to 50 lines)
-- p_expected_updated_at (editing): the invoice as you loaded it. If someone else changed it
-- since (for example added a payment), nothing is saved and you get 'invoice_changed'.
-- Everything is saved together, or nothing is.
create or replace function public.save_invoice(
  p_company_id          uuid,
  p_invoice_id          uuid,
  p_job_id              uuid,
  p_invoice             jsonb,
  p_lines               jsonb,
  p_expected_updated_at timestamptz default null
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
  v_phone     text;
  v_decimals  integer;
  v_today     date;
  v_issued    date;
  v_due       date;
  v_name      text := btrim(coalesce(p_invoice->>'bill_name', ''));
  v_address   text := nullif(btrim(coalesce(p_invoice->>'bill_address', '')), '');
  v_notes     text := nullif(btrim(coalesce(p_invoice->>'notes', '')), '');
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
begin
  if (select auth.uid()) is null or not private.has_role(p_company_id, array['owner','admin','office']) then
    raise exception 'not_allowed';
  end if;
  select * into v_company from public.companies c where c.id = p_company_id;
  v_decimals := private.currency_decimals(v_company.currency);
  v_today := (now() at time zone coalesce(v_company.timezone, 'Asia/Kuwait'))::date;

  if v_id is null then
    -- New invoice: lock the job, so it can't be invoiced twice at the same moment.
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
    -- New invoices use the company's VAT rate of today. Later changes don't touch old invoices.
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
    select * into v_job from public.jobs j where j.id = v_inv.job_id for update;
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
    exception when others then
      raise exception 'invalid_line';
    end;
    if char_length(v_desc) < 1 or char_length(v_desc) > 300
       or v_qty is null or v_qty <= 0 or v_qty > 99999999 or v_qty <> round(v_qty, 2)
       or v_price < 0 or v_price > 99999999999 or v_price <> round(v_price, v_decimals) then
      raise exception 'invalid_line';
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price, v_decimals);
    v_lines := v_lines || jsonb_build_object('d', v_desc, 'q', v_qty, 'p', v_price, 't', round(v_qty * v_price, v_decimals), 'o', v_ord);
  end loop;
  if v_subtotal <= 0 then
    raise exception 'invalid_invoice' using hint = 'empty';
  end if;
  if v_subtotal > 99999999999 then
    raise exception 'invalid_line';
  end if;
  v_vat := round(v_subtotal * v_rate / 100, v_decimals);

  select c.phone into v_phone from public.customers c where c.id = v_job.customer_id;

  if v_id is null then
    insert into public.invoices (company_id, number, job_id, customer_id, status, issued_on, due_on, bill_name, bill_phone, bill_address,
                                 seller, subtotal, vat_rate, vat_amount, total, notes, created_by, created_at, updated_at)
    values (p_company_id, private.next_invoice_number(p_company_id), v_job.id, v_job.customer_id, 'issued', v_issued, v_due, v_name, v_phone, v_address,
            '{}'::jsonb, v_subtotal, v_rate, v_vat, v_subtotal + v_vat, v_notes, (select auth.uid()), now(), now())
    returning id into v_id;
  else
    if v_subtotal + v_vat < v_inv.paid_amount then
      raise exception 'invoice_below_paid';
    end if;
    update public.invoices set
      issued_on = v_issued, due_on = v_due, bill_name = v_name, bill_phone = v_phone, bill_address = v_address,
      subtotal = v_subtotal, vat_amount = v_vat, total = v_subtotal + v_vat, notes = v_notes, updated_at = now()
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

  insert into public.invoice_lines (company_id, invoice_id, description, quantity, unit_price, line_total, position)
  select p_company_id, v_id, l->>'d', (l->>'q')::numeric, (l->>'p')::numeric, (l->>'t')::numeric, (l->>'o')::integer
  from jsonb_array_elements(v_lines) as l;

  -- The job's charge is the invoice amount before VAT, so revenue and the invoice always agree.
  if v_job.charge is distinct from v_subtotal then
    update public.jobs set charge = v_subtotal where id = v_job.id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_invoice(uuid, uuid, uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.save_invoice(uuid, uuid, uuid, jsonb, jsonb, timestamptz) to authenticated;

-- ---------- Void an invoice (owner or admin) ----------
-- Only an invoice with no payments can be voided: delete its payments first.
-- The job stays Done, and it can be invoiced again (with a new number).
create or replace function public.void_invoice(p_invoice_id uuid, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id for update;
  if not found or (select auth.uid()) is null or not private.has_role(v_inv.company_id, array['owner','admin']) then
    raise exception 'not_allowed';
  end if;
  if v_inv.status <> 'issued' then
    raise exception 'invoice_void';
  end if;
  if v_inv.paid_amount > 0 then
    raise exception 'invoice_has_payments';
  end if;
  if char_length(coalesce(v_reason, '')) > 300 then
    raise exception 'invalid_invoice' using hint = 'too_long';
  end if;
  update public.invoices set
    status = 'void', void_reason = v_reason, voided_at = now(), voided_by = (select auth.uid()), updated_at = now()
  where id = p_invoice_id;
  return p_invoice_id;
end;
$$;
revoke all on function public.void_invoice(uuid, text) from public, anon;
grant execute on function public.void_invoice(uuid, text) to authenticated;

-- Tell the API about the new tables and columns straight away.
notify pgrst, 'reload schema';
