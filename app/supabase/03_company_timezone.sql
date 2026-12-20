-- =====================================================================
-- HVAC app: step 3, each company gets its own time zone
-- Run AFTER 02_phone_and_all_countries.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- How dates work in this app:
-- * Every moment is stored in UTC (timestamptz). Supabase does this by itself.
-- * "Today", "this month" and report date ranges use the company's time zone,
--   so a job done at 11:30 PM on the 31st in Kuwait always counts in that month,
--   wherever the person opening the report is.
-- =====================================================================

alter table public.companies add column if not exists timezone text not null default 'Asia/Kuwait';

-- Existing companies: pick the right zone from their country (only if still on the default).
update public.companies
set timezone = case country
  when 'SA' then 'Asia/Riyadh'
  when 'AE' then 'Asia/Dubai'
  when 'QA' then 'Asia/Qatar'
  when 'BH' then 'Asia/Bahrain'
  when 'OM' then 'Asia/Muscat'
  else timezone
end
where timezone = 'Asia/Kuwait' and country in ('SA','AE','QA','BH','OM');

-- Only real time zone names are allowed (e.g. Asia/Kuwait, Europe/London, UTC).
create or replace function private.check_company_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid_timezone';
  end if;
  return new;
end;
$$;

drop trigger if exists companies_check_timezone on public.companies;
create trigger companies_check_timezone
  before insert or update of timezone on public.companies
  for each row execute function private.check_company_timezone();

-- create_company now also saves the time zone
drop function if exists public.create_company(text, text, text, text, text);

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

  -- One company per account (stops double clicks creating two companies)
  if exists (select 1 from public.company_members where user_id = v_user) then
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

revoke all on function public.create_company(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_company(text, text, text, text, text, text) to authenticated;
