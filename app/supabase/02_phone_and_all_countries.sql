-- =====================================================================
-- HVAC app: step 2, phone number + all countries and more currencies
-- Run AFTER 01_foundation.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
-- =====================================================================

-- Any country (2-letter code like KW) and any currency (3-letter code like KWD)
alter table public.companies drop constraint if exists companies_country_check;
alter table public.companies drop constraint if exists companies_currency_check;
alter table public.companies add constraint companies_country_check  check (country  ~ '^[A-Z]{2}$');
alter table public.companies add constraint companies_currency_check check (currency ~ '^[A-Z]{3}$');

-- Phone number of each team member, stored in international format (+96550012345)
alter table public.company_members add column if not exists phone text;
alter table public.company_members drop constraint if exists company_members_phone_check;
alter table public.company_members add constraint company_members_phone_check
  check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$');

-- create_company now also saves the owner's phone number
drop function if exists public.create_company(text, text, text, text);

create or replace function public.create_company(
  p_name      text,
  p_country   text,
  p_currency  text,
  p_full_name text,
  p_phone     text default null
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

  -- One company per account (stops double clicks creating two companies)
  if exists (select 1 from public.company_members where user_id = v_user) then
    raise exception 'already_has_company';
  end if;

  insert into public.companies (name, country, currency, created_by)
  values (btrim(p_name), upper(p_country), upper(p_currency), v_user)
  returning id into v_company;

  insert into public.company_members (company_id, user_id, role, full_name, phone)
  values (v_company, v_user, 'owner', nullif(btrim(p_full_name), ''), nullif(btrim(p_phone), ''));

  return v_company;
end;
$$;

revoke all on function public.create_company(text, text, text, text, text) from public, anon;
grant execute on function public.create_company(text, text, text, text, text) to authenticated;
