-- =============================================================================
-- IEUM MAP — Phase 5.5.3 rooms management harden (DRAFT 009) — FINAL
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview) only after explicit approval.
-- Never Production. No data DELETE/TRUNCATE. $0. Phase 5.5.4 / Phase 6 off.
--
-- FIX (vs tip 0970409): Table-level REVOKE INSERT does NOT remove 008
-- column-level GRANT INSERT (col…). Explicitly REVOKE INSERT/UPDATE on EVERY
-- rooms column for anon/authenticated/PUBLIC.
--
-- Phase 5.5.3 C: Client INSERT deny policy is AS RESTRICTIVE so it AND-fails
-- even if a permissive INSERT policy is later re-added. Keep SELECT policy,
-- RLS ON, 008 UUID INVOKER trigger. App create = service_role for guest+member.
--
-- Prerequisites:
--   • Migrations 001–005 applied
--   • Draft 008 applied (created_by_user_id + prior anti-forge stack)
--   • App create uses service_role for ALL room INSERTs (member + guest)
--     BEFORE apply — see design doc apply sequence A–G.
--
-- Current public.rooms columns (static revoke list — re-check after ALTER ADD):
--   id, name, topic, category, intro, lat, lng, created_at,
--   created_by_nickname, occupant_count, cover_url, host_token_hash,
--   created_by_user_id
--
-- Generate revoke list after schema drift (read-only; paste into editor):
--   select format(
--     'revoke insert (%I) on table public.rooms from public, anon, authenticated;',
--     column_name)
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'rooms'
--   order by ordinal_position;
--   -- same for update (…)
--
-- Who may read host_token_hash: service_role / postgres / supabase_admin ONLY.
-- Who may INSERT rooms: service_role (Next) / SQL admin ONLY.
-- Preserves row data + 006/007. Does NOT claim Presence remote forge fixed.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Table-level cleanup (necessary but NOT sufficient after 008 column grants)
-- -----------------------------------------------------------------------------
revoke all on table public.rooms from public;
revoke select, insert, update, delete on table public.rooms from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1) Column INSERT/UPDATE — revoke EVERY current column (008 drift fix)
-- -----------------------------------------------------------------------------
-- Postgres: REVOKE INSERT ON TABLE leaves prior GRANT INSERT (col…) intact.
-- Must revoke per column. service_role is unaffected (bypasses GRANT/RLS).

revoke insert (
  id,
  name,
  topic,
  category,
  intro,
  lat,
  lng,
  created_at,
  created_by_nickname,
  occupant_count,
  cover_url,
  host_token_hash,
  created_by_user_id
) on table public.rooms from public, anon, authenticated;

revoke update (
  id,
  name,
  topic,
  category,
  intro,
  lat,
  lng,
  created_at,
  created_by_nickname,
  occupant_count,
  cover_url,
  host_token_hash,
  created_by_user_id
) on table public.rooms from public, anon, authenticated;

-- No GRANT INSERT/UPDATE to anon/authenticated/PUBLIC.

-- -----------------------------------------------------------------------------
-- 2) SELECT harden — revoke all column SELECT, grant approved public cols only
-- -----------------------------------------------------------------------------
revoke select (
  id,
  name,
  topic,
  category,
  intro,
  lat,
  lng,
  created_at,
  created_by_nickname,
  occupant_count,
  cover_url,
  host_token_hash,
  created_by_user_id
) on table public.rooms from public, anon, authenticated;

grant select (
  id,
  name,
  topic,
  category,
  intro,
  lat,
  lng,
  created_at,
  created_by_nickname,
  created_by_user_id,
  occupant_count,
  cover_url
) on table public.rooms to anon, authenticated;

-- Belt: hash never SELECT-able by clients (even if listed above by mistake).
revoke select (host_token_hash) on table public.rooms from public, anon, authenticated;

comment on column public.rooms.host_token_hash is
  'SHA-256 hex of host token. Server (service_role) read/write only. Never grant SELECT/INSERT/UPDATE to anon/authenticated/PUBLIC. NULL = legacy / not deletable via host token.';

-- -----------------------------------------------------------------------------
-- 3) RLS dual protection — RESTRICTIVE client INSERT deny; keep SELECT + UUID trigger
-- -----------------------------------------------------------------------------
-- All creates go through service_role (bypasses RLS). AS RESTRICTIVE WITH CHECK
-- (false) AND-fails client INSERT even if a permissive INSERT policy returns.
-- Keep rooms_enforce_created_by_user_id INVOKER trigger (service_role pass-through;
-- FK ON DELETE SET NULL still allowed on UPDATE-to-NULL).

drop policy if exists "rooms are insertable by anon" on public.rooms;
drop policy if exists "rooms insert creator uid check" on public.rooms;
drop policy if exists "rooms insert denied for clients" on public.rooms;

create policy "rooms insert denied for clients"
  on public.rooms
  as restrictive
  for insert
  to anon, authenticated
  with check (false);

-- SELECT policy from 001 unchanged ("rooms are readable by anon" USING true).
-- No client UPDATE/DELETE policies.
-- Ensure RLS remains enabled:
alter table public.rooms enable row level security;

-- Trigger from 008 must remain (do not drop). Reaffirm comment only.
comment on function public.rooms_enforce_created_by_user_id() is
  'Phase 5.4.5.1 INVOKER + 5.5.3: clients forced to auth.uid(); service_role/admin pass-through; UPDATE to NULL always allowed for FK. Kept under 009 RESTRICTIVE client INSERT deny.';

-- occupant_count default for trusted inserts that omit the column.
alter table public.rooms
  alter column occupant_count set default 1;

commit;

-- =============================================================================
-- ROLLBACK A — data-preserving; DO NOT re-open forge / hash disclosure
-- FORBIDDEN:
--   • grant select on table public.rooms (table-wide)
--   • grant select (host_token_hash) to anon/authenticated/PUBLIC
--   • grant insert on table / grant insert (any col) to clients
--   • drop RESTRICTIVE client-deny INSERT policy OR restore WITH CHECK (true)
--   • drop 008 UUID trigger
-- SQL: no-op. App keeps service_role create.
-- =============================================================================

-- =============================================================================
-- ROLLBACK B — weaker; separate explicit approval only
-- Restore client INSERT of non-sensitive cols + restore uuid WITH CHECK policy
-- (not WITH CHECK true). Still FORBIDDEN: hash SELECT; hash/uuid/occupant INSERT.
-- Prefer fixing app instead.
-- =============================================================================
-- begin;
-- drop policy if exists "rooms insert denied for clients" on public.rooms;
-- create policy "rooms insert creator uid check"
--   on public.rooms for insert
--   to anon, authenticated
--   with check (
--     created_by_user_id is null
--     or created_by_user_id = (select auth.uid())
--   );
-- revoke insert on table public.rooms from anon, authenticated;
-- grant insert (
--   id, name, topic, category, intro, lat, lng, created_at,
--   created_by_nickname, cover_url
-- ) on table public.rooms to anon, authenticated;
-- -- still omit: host_token_hash, occupant_count, created_by_user_id
-- -- SELECT harden stays (no hash SELECT).
-- commit;
