-- =====================================================================
-- Step 7: your own lead sources and services
-- Run this AFTER 04_leads.sql. Safe to run again.
--
-- Each company can add its own choices next to the built-in ones
-- (e.g. source "Facebook", service "Duct cleaning"). They are saved once
-- and offered to everyone in the company from then on.
-- Leads (and later jobs) store the built-in key (e.g. 'whatsapp') or,
-- for your own choices, the id of the choice, so renaming one updates
-- every lead that uses it.
-- =====================================================================

create table if not exists public.company_options (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  kind        text not null check (kind in ('lead_source', 'service')),
  label       text not null check (char_length(btrim(label)) between 1 and 40),
  hidden      boolean not null default false,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The same name cannot be added twice (capital letters and spaces do not count).
create unique index if not exists company_options_unique_label
  on public.company_options (company_id, kind, lower(btrim(label)));
create index if not exists company_options_company_idx on public.company_options (company_id, kind, created_at);

create or replace function private.company_options_before_write()
returns trigger
language plpgsql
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
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists company_options_before_write on public.company_options;
create trigger company_options_before_write
  before insert or update on public.company_options
  for each row execute function private.company_options_before_write();

-- ---------- Row Level Security ----------
alter table public.company_options enable row level security;

drop policy if exists "members can read options" on public.company_options;
create policy "members can read options"
  on public.company_options for select to authenticated
  using ((select private.is_member(company_id)));

drop policy if exists "office team can add options" on public.company_options;
create policy "office team can add options"
  on public.company_options for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

-- Renaming and hiding: owner or admin only (in Settings).
drop policy if exists "owner or admin can edit options" on public.company_options;
create policy "owner or admin can edit options"
  on public.company_options for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])))
  with check ((select private.has_role(company_id, array['owner','admin'])));

-- No delete: a choice that is no longer used is hidden instead, so old records keep their name.

grant select, insert, update on public.company_options to authenticated;

-- ---------- Is this a valid source / service for this company? ----------
create or replace function private.option_ok(p_company_id uuid, p_kind text, p_value text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when p_value is null then true
    when p_kind = 'lead_source' and p_value in ('whatsapp','call','instagram','snapchat','tiktok','google','website','referral','walk_in','other') then true
    when p_kind = 'service' and p_value in ('installation','repair','maintenance','cleaning','amc','other') then true
    else exists (
      select 1 from public.company_options o
      where o.id::text = p_value and o.company_id = p_company_id and o.kind = p_kind
    )
  end;
$$;

-- Leads: replace the fixed lists with the check above.
alter table public.leads drop constraint if exists leads_source_check;
alter table public.leads drop constraint if exists leads_service_check;

create or replace function private.leads_check_options()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source is null or not private.option_ok(new.company_id, 'lead_source', new.source) then
    raise exception 'invalid_option' using hint = 'source';
  end if;
  if not private.option_ok(new.company_id, 'service', new.service) then
    raise exception 'invalid_option' using hint = 'service';
  end if;
  return new;
end;
$$;

drop trigger if exists leads_check_options on public.leads;
create trigger leads_check_options
  before insert or update of source, service, company_id on public.leads
  for each row execute function private.leads_check_options();
