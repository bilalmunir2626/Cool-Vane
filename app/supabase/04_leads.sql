-- =====================================================================
-- HVAC app: Leads
-- Run AFTER 03_company_timezone.sql.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it will not duplicate anything.
--
-- Who can do what:
-- * Owner, admin and office staff can see, add and edit leads.
-- * Only the owner or an admin can delete a lead.
-- * Technicians do not see leads.
-- * Every company sees only its own leads.
-- =====================================================================

create table if not exists public.leads (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies(id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  phone            text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_country    text check (phone_country is null or phone_country ~ '^[A-Z]{2}$'),
  area             text check (area is null or char_length(area) <= 120),
  source           text not null default 'whatsapp'
                   check (source in ('whatsapp','call','instagram','snapchat','tiktok','google','website','referral','walk_in','other')),
  service          text
                   check (service is null or service in ('installation','repair','maintenance','cleaning','amc','other')),
  stage            text not null default 'new'
                   check (stage in ('new','contacted','quote_sent','won','lost')),
  lost_reason      text
                   check (lost_reason is null or lost_reason in ('price','no_reply','competitor','not_needed','other')),
  -- Money in the company currency (3 decimals covers KWD, BHD and OMR).
  estimated_value  numeric(14,3) check (estimated_value is null or estimated_value >= 0),
  -- A calendar day in the company's own time zone (no time part on purpose).
  follow_up_on     date,
  notes            text check (notes is null or char_length(notes) <= 2000),
  created_by       uuid references auth.users(id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  stage_changed_at timestamptz not null default now(),
  -- When the lead was won or lost (empty while it is still open). Used by reports.
  closed_at        timestamptz
);

create index if not exists leads_company_created_idx  on public.leads (company_id, created_at desc);
create index if not exists leads_company_stage_idx    on public.leads (company_id, stage);
create index if not exists leads_company_followup_idx on public.leads (company_id, follow_up_on) where follow_up_on is not null;
create index if not exists leads_company_closed_idx   on public.leads (company_id, closed_at) where closed_at is not null;
create index if not exists leads_company_phone_idx    on public.leads (company_id, phone) where phone is not null;

-- ---------- Keeps dates and the lost reason correct by itself ----------
create or replace function private.leads_before_write()
returns trigger
language plpgsql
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
    new.created_by := old.created_by;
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

drop trigger if exists leads_before_write on public.leads;
create trigger leads_before_write
  before insert or update on public.leads
  for each row execute function private.leads_before_write();

-- ---------- Row Level Security ----------
alter table public.leads enable row level security;

drop policy if exists "sales team can read leads" on public.leads;
create policy "sales team can read leads"
  on public.leads for select to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "sales team can add leads" on public.leads;
create policy "sales team can add leads"
  on public.leads for insert to authenticated
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "sales team can edit leads" on public.leads;
create policy "sales team can edit leads"
  on public.leads for update to authenticated
  using ((select private.has_role(company_id, array['owner','admin','office'])))
  with check ((select private.has_role(company_id, array['owner','admin','office'])));

drop policy if exists "owner or admin can delete leads" on public.leads;
create policy "owner or admin can delete leads"
  on public.leads for delete to authenticated
  using ((select private.has_role(company_id, array['owner','admin'])));

-- ---------- Table permissions ----------
revoke all on public.leads from anon, authenticated;
grant select, insert, update, delete on public.leads to authenticated;
