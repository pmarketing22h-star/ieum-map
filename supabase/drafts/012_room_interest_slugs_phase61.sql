-- =============================================================================
-- IEUM MAP — Phase 6.1 room interest_slugs (DRAFT 012) — HARDENED R1
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user approval. Never Production. ₩0. No new env.
--
-- Depends on: rooms table (existing); interest_tags from 007 for non-empty
-- slug validation (empty '{}' always OK; non-empty requires 007 + active slug).
-- Does NOT apply SQL 011. Does NOT wire B3-0 / IEUM_JOIN_SECRET.
-- Back-compat: existing rooms keep default '{}' (untagged).
--
-- Security (keep 007/008/009/010):
--   • Additive column only — no table-wide GRANT; no host_token_hash SELECT
--   • GRANT SELECT (interest_slugs) only to anon/authenticated; REVOKE client writes
--   • Never re-open anon/authenticated INSERT/UPDATE on rooms
--   • Create path stays service_role (app); RESTRICTIVE insert-deny from 009 untouched
--   • R1: service_role needs SELECT (slug, active) on interest_tags — INVOKER trigger
--     runs as service_role; 007 granted catalog SELECT only to anon/authenticated
--   • R1: explicit service_role SELECT/INSERT (interest_slugs) for create/read path
-- Atomic: single BEGIN…COMMIT; failure rolls back column/constraint/trigger/grants.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Additive column — public room tags (max 3), not member interests
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists interest_slugs text[] not null default '{}'::text[];

comment on column public.rooms.interest_slugs is
  'Phase 6.1 optional interest_tags slugs (max 3, unique, active-only). Empty = untagged room. Public room metadata; never stores other members'' profile_interests.';

-- Length bound (empty OK). Slug membership + uniqueness enforced in trigger.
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

-- Validate: max 3, no null/blank elements, no duplicates, active interest_tags only.
-- Empty array always allowed (back-compat). Non-empty requires public.interest_tags.
create or replace function public.rooms_interest_slugs_validate()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  bad text;
  distinct_n int;
begin
  if new.interest_slugs is null then
    new.interest_slugs := '{}'::text[];
  end if;

  if exists (
    select 1
    from unnest(new.interest_slugs) as s
    where s is null or btrim(s) = ''
  ) then
    raise exception 'interest_slugs_blank_or_null'
      using errcode = '22023';
  end if;

  if cardinality(new.interest_slugs) > 3 then
    raise exception 'interest_slugs_max_3' using errcode = '22023';
  end if;

  select count(distinct s) into distinct_n
  from unnest(new.interest_slugs) as s;
  if distinct_n is distinct from cardinality(new.interest_slugs) then
    raise exception 'interest_slugs_duplicate' using errcode = '22023';
  end if;

  -- Empty = untagged; no catalog lookup needed.
  if cardinality(new.interest_slugs) = 0 then
    return new;
  end if;

  if to_regclass('public.interest_tags') is null then
    raise exception 'interest_tags_missing: apply 007 before non-empty room tags'
      using errcode = '42P01';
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

comment on function public.rooms_interest_slugs_validate() is
  'Phase 6.1: rooms.interest_slugs max 3, unique, no blank; non-empty must match active interest_tags. Empty OK. INVOKER + search_path=''''.';

drop trigger if exists rooms_interest_slugs_validate_trg on public.rooms;
create trigger rooms_interest_slugs_validate_trg
  before insert or update of interest_slugs on public.rooms
  for each row
  execute function public.rooms_interest_slugs_validate();

-- Trigger EXECUTE: service_role create only (009). Do not grant to clients.
revoke all on function public.rooms_interest_slugs_validate() from public;
revoke all on function public.rooms_interest_slugs_validate() from anon;
revoke all on function public.rooms_interest_slugs_validate() from authenticated;
grant execute on function public.rooms_interest_slugs_validate() to service_role;

-- -----------------------------------------------------------------------------
-- 2) Privilege gap fix (R1) — INVOKER trigger + create path as service_role
-- -----------------------------------------------------------------------------
-- Live Preview pre-check (2026-12-09): service_tags_select=false while
-- service_rooms_insert=true. SECURITY INVOKER validate() SELECTs interest_tags
-- as the inserting role (service_role). 007 granted SELECT only to
-- anon/authenticated — non-empty tags would fail without this grant.
-- Minimal columns only (slug + active). Do NOT grant to anon/authenticated here
-- (they already have table SELECT from 007; do not expand).
grant select (slug, active) on table public.interest_tags to service_role;

-- Create/read path: ensure service_role can INSERT + SELECT the new column.
-- Live check already had rooms INSERT; explicit column grants survive ADD COLUMN
-- + any future column-level revoke drift (009 pattern).
grant select (interest_slugs) on table public.rooms to service_role;
grant insert (interest_slugs) on table public.rooms to service_role;

-- -----------------------------------------------------------------------------
-- 3) Client column grants — align with 009 (SELECT public fields only)
-- -----------------------------------------------------------------------------
-- Clients may read tags for map matching. Writes stay service_role INSERT only.
-- Do NOT grant SELECT (host_token_hash). Do NOT table-wide GRANT INSERT/UPDATE.
-- Do NOT expand anon/authenticated beyond SELECT (interest_slugs).
grant select (interest_slugs) on table public.rooms to anon, authenticated;
revoke insert (interest_slugs) on table public.rooms from public, anon, authenticated;
revoke update (interest_slugs) on table public.rooms from public, anon, authenticated;

-- Belt: hash must stay non-readable by clients (009).
revoke select (host_token_hash) on table public.rooms from public, anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Apply plan (human only — agent must not execute)
-- -----------------------------------------------------------------------------
-- 1) Run pre-check SQL (see Phase 6.1.1 review doc) on ieum-preview.
-- 2) Open Supabase SQL editor for ieum-preview (ifdrqrznkrlgkguobjjj).
-- 3) Paste this file; run once (single transaction).
-- 4) Run post-verify SQL from the review doc (incl. R1 privilege + tagged create).
-- 5) Redeploy / refresh Preview — create with tags should persist.
-- 6) Rollback A (data-preserving): drop trigger + function; revoke 012 grants only.
--      drop trigger if exists rooms_interest_slugs_validate_trg on public.rooms;
--      drop function if exists public.rooms_interest_slugs_validate();
--      revoke select (interest_slugs) on table public.rooms from anon, authenticated;
--      revoke select (interest_slugs), insert (interest_slugs)
--        on table public.rooms from service_role;
--      revoke select (slug, active) on table public.interest_tags from service_role;
--      -- FORBIDDEN on rollback: grant client INSERT/UPDATE; grant hash SELECT;
--      -- drop 007/008/009/010 controls; truncate/delete rooms or interest_tags.
-- 7) Rollback B (destructive, approval only): also
--      alter table public.rooms drop constraint if exists rooms_interest_slugs_max_3;
--      alter table public.rooms drop column if exists interest_slugs;
