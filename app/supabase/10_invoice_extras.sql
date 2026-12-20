-- =====================================================================
-- 10: Invoices without a job, and your company logo on invoices.
-- Run this once in Supabase > SQL Editor, AFTER 09_invoices.sql.
-- Safe to run again.
-- =====================================================================

-- ---------- 1. An invoice can be made without a job ----------
-- (For example a part sold over the counter.) Invoices made from a job still keep their job.
alter table public.invoices alter column job_id drop not null;

-- An invoice made without a job can count in profit (a sale) or only track the money owed.
-- The person chooses on each invoice. Invoices from a job always count, through the job itself.
alter table public.invoices add column if not exists counts_in_profit boolean not null default true;
alter table public.invoices drop constraint if exists invoices_job_counts_check;
alter table public.invoices add constraint invoices_job_counts_check check (job_id is null or counts_in_profit);

-- ---------- Create or edit an invoice (now also without a job) ----------
-- p_invoice: { issued_on, due_on, bill_name, bill_address, notes, counts_in_profit (no job only, default true) }
-- p_lines:   [{ description, quantity, unit_price }, ...]  (1 to 50 lines)
-- p_expected_updated_at (editing): the invoice as you loaded it. If someone else changed it
-- since (for example added a payment), nothing is saved and you get 'invoice_changed'.
-- New invoice from a Done job: give p_job_id.
-- New invoice without a job: p_job_id null, and p_customer_id (a saved customer) or p_new_customer
--   ({ name, phone, phone_country, area, address }) to add the customer in the same step.
-- Everything is saved together, or nothing is.
drop function if exists public.save_invoice(uuid, uuid, uuid, jsonb, jsonb, timestamptz);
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

  insert into public.invoice_lines (company_id, invoice_id, description, quantity, unit_price, line_total, position)
  select p_company_id, v_id, l->>'d', (l->>'q')::numeric, (l->>'p')::numeric, (l->>'t')::numeric, (l->>'o')::integer
  from jsonb_array_elements(v_lines) as l;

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


-- ---------- 2. Company logo ----------
-- The file lives in Supabase Storage, bucket "company-logos", in a folder named after the company:
--   <company id>/logo-<time>.png
-- companies.invoice_logo keeps that path. Logos are public pictures (they are printed on invoices),
-- but only the company's owner or admins can upload, replace or delete them.
alter table public.companies add column if not exists invoice_logo text;
alter table public.companies drop constraint if exists companies_invoice_logo_check;
alter table public.companies add constraint companies_invoice_logo_check
  check (invoice_logo is null or (char_length(invoice_logo) <= 200 and starts_with(invoice_logo, id::text || '/')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-logos', 'company-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "company logos: members can list" on storage.objects;
create policy "company logos: members can list"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.company_id::text = (storage.foldername(name))[1])
  );

drop policy if exists "company logos: owner or admin can upload" on storage.objects;
create policy "company logos: owner or admin can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );

drop policy if exists "company logos: owner or admin can replace" on storage.objects;
create policy "company logos: owner or admin can replace"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );

drop policy if exists "company logos: owner or admin can delete" on storage.objects;
create policy "company logos: owner or admin can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (select 1 from public.company_members m
                where m.user_id = (select auth.uid()) and m.company_id::text = (storage.foldername(name))[1]
                  and m.role in ('owner', 'admin'))
  );

notify pgrst, 'reload schema';
