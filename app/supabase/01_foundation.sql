-- =====================================================================
-- HVAC app: step 1, foundation (companies + team members + security)
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
-- =====================================================================

-- ---------- Private helper schema (not reachable from the browser) ----------
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------- Companies (one row per HVAC business) ----------
create table if not exists public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  country     text not null default 'KW'  check (country  in ('KW','AE','SA','QA','BH','OM')),
  currency    text not null default 'KWD' check (currency in ('KWD','AED','SAR','QAR','BHD','OMR')),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------- Company members (who works in which company, and their role) ----------
create table if not exists public.company_members (
  company_id  uuid not null references public.companies(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null default 'office' check (role in ('owner','admin','office','technician')),
  full_name   text check (full_name is null or char_length(full_name) <= 120),
  created_at  timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index if not exists company_members_user_id_idx on public.company_members(user_id);

-- ---------- Helper functions used by the security rules ----------
create or replace function private.is_member(p_company_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id and m.user_id = (select auth.uid())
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
  );
$$;

revoke all on function private.is_member(uuid)         from public, anon;
revoke all on function private.has_role(uuid, text[])  from public, anon;
grant execute on function private.is_member(uuid)        to authenticated;
grant execute on function private.has_role(uuid, text[]) to authenticated;

-- ---------- Row Level Security: each company sees only its own data ----------
alter table public.companies       enable row level security;
alter table public.company_members enable row level security;

drop policy if exists "members can read their company" on public.companies;
create policy "members can read their company"
  on public.companies for select to authenticated
  using ((select private.is_member(id)));

drop policy if exists "owner or admin can edit company" on public.companies;
create policy "owner or admin can edit company"
  on public.companies for update to authenticated
  using ((select private.has_role(id, array['owner','admin'])))
  with check ((select private.has_role(id, array['owner','admin'])));

drop policy if exists "members can see their team" on public.company_members;
create policy "members can see their team"
  on public.company_members for select to authenticated
  using ((select private.is_member(company_id)));

-- No insert/delete policies on purpose: companies are created only through
-- the create_company function below, and team management comes later.

-- ---------- Table permissions ----------
revoke all on public.companies       from anon, authenticated;
revoke all on public.company_members from anon, authenticated;
grant select, update on public.companies       to authenticated;
grant select         on public.company_members to authenticated;

-- ---------- Create a company + make the signed-in user its owner ----------
create or replace function public.create_company(
  p_name      text,
  p_country   text,
  p_currency  text,
  p_full_name text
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
  values (btrim(p_name), p_country, p_currency, v_user)
  returning id into v_company;

  insert into public.company_members (company_id, user_id, role, full_name)
  values (v_company, v_user, 'owner', nullif(btrim(p_full_name), ''));

  return v_company;
end;
$$;

revoke all on function public.create_company(text, text, text, text) from public, anon;
grant execute on function public.create_company(text, text, text, text) to authenticated;
