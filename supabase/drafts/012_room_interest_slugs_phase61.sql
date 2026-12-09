-- =============================================================================
-- IEUM MAP — Phase 6.1 room interest_slugs (DRAFT 012)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user approval. Never Production. ₩0. No new env.
--
-- Depends on: rooms table (existing); ideally interest_tags from 007 for FK
-- validation trigger (soft — app also validates against catalog).
-- Does NOT apply SQL 011. Does NOT wire B3-0 / IEUM_JOIN_SECRET.
-- Back-compat: existing rooms keep default '{}' (untagged).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Additive column — public room tags (max 3), not member interests
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists interest_slugs text[] not null default '{}'::text[];

comment on column public.rooms.interest_slugs is
  'Phase 6.1 optional interest_tags slugs (max 3). Empty = untagged room. Public; never stores other members'' profile_interests.';

-- Length bound (empty OK). Slug membership validated in app + optional trigger.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'rooms_interest_slugs_max_3'
      and conrelid = 'public.rooms'::regclass
  ) then
    alter table public.rooms
      add constraint rooms_interest_slugs_max_3
      check (cardinality(interest_slugs) <= 3);
  end if;
end $$;

-- Optional: reject unknown slugs when interest_tags exists (007 applied).
create or replace function public.rooms_interest_slugs_validate()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  bad text;
begin
  if new.interest_slugs is null then
    new.interest_slugs := '{}'::text[];
  end if;
  if cardinality(new.interest_slugs) > 3 then
    raise exception 'interest_slugs_max_3' using errcode = '22023';
  end if;
  if to_regclass('public.interest_tags') is null then
    return new;
  end if;
  select s into bad
  from unnest(new.interest_slugs) as s
  where not exists (
    select 1
    from public.interest_tags t
    where t.slug = s and t.active is true
  )
  limit 1;
  if bad is not null then
    raise exception 'invalid_interest_tags: %', bad using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists rooms_interest_slugs_validate_trg on public.rooms;
create trigger rooms_interest_slugs_validate_trg
  before insert or update of interest_slugs on public.rooms
  for each row
  execute function public.rooms_interest_slugs_validate();

-- -----------------------------------------------------------------------------
-- 2) Column grants — align with 009 style (SELECT public fields only)
-- -----------------------------------------------------------------------------
-- Clients may read tags for map matching. Writes stay service_role INSERT only.
grant select (interest_slugs) on table public.rooms to anon, authenticated;
revoke insert (interest_slugs) on table public.rooms from public, anon, authenticated;
revoke update (interest_slugs) on table public.rooms from public, anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Apply plan (human only — agent must not execute)
-- -----------------------------------------------------------------------------
-- 1) Open Supabase SQL editor for ieum-preview (ifdrqrznkrlgkguobjjj).
-- 2) Paste this file; run once.
-- 3) Verify:
--      select column_name, data_type
--      from information_schema.columns
--      where table_schema = 'public' and table_name = 'rooms'
--        and column_name = 'interest_slugs';
--      select interest_slugs from public.rooms limit 5;
-- 4) Redeploy / refresh Preview — create with tags should persist.
-- 5) Rollback A (data-preserving): drop trigger + function; keep column.
--      drop trigger if exists rooms_interest_slugs_validate_trg on public.rooms;
--      drop function if exists public.rooms_interest_slugs_validate();
-- 6) Rollback B (destructive, approval only): also
--      alter table public.rooms drop column if exists interest_slugs;
