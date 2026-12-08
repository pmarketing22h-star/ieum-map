-- =============================================================================
-- IEUM MAP — Phase 5.5.3 rooms management harden (DRAFT 009)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview) only after explicit approval.
-- Never Production. No data DELETE/TRUNCATE. $0. Phase 5.5.4 / Phase 6 off.
--
-- Prerequisites (must already be true on target DB):
--   • Migrations 001–005 applied
--   • Draft 008 applied (created_by_user_id column + anti-forge GRANT/RLS/trigger)
--   • App create path uses service_role for ALL room INSERTs (member + guest)
--     BEFORE or WITH this SQL — see design doc apply sequence.
--
-- Why:
--   R9  host_token_hash readable via table SELECT / PostgREST / SELECT *
--   R10 host_token_hash writable on client INSERT (guest create used anon)
--   R11 occupant_count forgeable on client INSERT
--   Direct PostgREST INSERT can bypass Next validation
--
-- Chosen stack (mirrors 008 style):
--   1) Column GRANT — SELECT omits host_token_hash; NO client INSERT at all
--   2) Keep 008 RLS + INVOKER trigger (do not loosen)
--   3) Next /api/rooms → JWT verify (members) + service_role INSERT (everyone)
--
-- Who may read host_token_hash:
--   • service_role (DELETE /api/rooms/[id] hash compare) — bypasses RLS/grants
--   • postgres / supabase_admin (SQL Editor) — intentional
--   • anon / authenticated / PUBLIC — NEVER
--
-- Who may INSERT rooms (incl. host_token_hash / occupant_count / created_by_*):
--   • service_role (Next create after server validation) only for app path
--   • postgres / supabase_admin — intentional admin writes
--   • anon / authenticated — NEVER (blocks PostgREST bypass)
--
-- Preserves: existing room rows, host_token_hash values, messages, 006/007/008,
--   Presence-based active mint glow (DB occupant_count is NOT live SoT).
-- Does NOT claim Presence remote forge fixed (Phase 5.5.4).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) SELECT — explicit public columns; omit host_token_hash
-- -----------------------------------------------------------------------------
-- Table-level SELECT includes every column (bypass of column omit). Revoke first.
-- Postgres: SELECT * requires privilege on every referenced column; after this,
-- clients must list only granted cols (app already uses PUBLIC_ROOM_COLUMNS*).

revoke all on table public.rooms from public;
revoke select on table public.rooms from anon, authenticated;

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

-- Explicit deny of sensitive column (belt; table SELECT already revoked).
revoke select (host_token_hash) on table public.rooms from public;
revoke select (host_token_hash) on table public.rooms from anon, authenticated;

comment on column public.rooms.host_token_hash is
  'SHA-256 hex of host token. Server (service_role) read/write only. Never grant SELECT/INSERT/UPDATE to anon/authenticated/PUBLIC. NULL = legacy / not deletable via host token.';

-- -----------------------------------------------------------------------------
-- 2) INSERT — service_role-only (block direct PostgREST INSERT bypass)
-- -----------------------------------------------------------------------------
-- 008 granted column INSERT including host_token_hash + occupant_count for
-- anon create+hash. 009 removes ALL client INSERT; Next must use service_role
-- for guest and member creates. Do NOT restore table-wide INSERT.

revoke insert on table public.rooms from public;
revoke insert on table public.rooms from anon, authenticated;

-- No GRANT INSERT to anon/authenticated.
-- service_role bypasses GRANT/RLS (Supabase default) for trusted Next writes.

-- Keep UPDATE/DELETE closed for clients (reaffirm; 008 already revoked).
revoke update on table public.rooms from public;
revoke update on table public.rooms from anon, authenticated;
revoke delete on table public.rooms from public;
revoke delete on table public.rooms from anon, authenticated;

-- Column-level belt: even if a future table INSERT is mistakenly restored,
-- these columns must stay off client INSERT lists.
revoke insert (host_token_hash) on table public.rooms from public;
revoke insert (host_token_hash) on table public.rooms from anon, authenticated;
revoke insert (occupant_count) on table public.rooms from public;
revoke insert (occupant_count) on table public.rooms from anon, authenticated;
revoke insert (created_by_user_id) on table public.rooms from public;
revoke insert (created_by_user_id) on table public.rooms from anon, authenticated;

revoke update (host_token_hash) on table public.rooms from public;
revoke update (host_token_hash) on table public.rooms from anon, authenticated;
revoke update (occupant_count) on table public.rooms from public;
revoke update (occupant_count) on table public.rooms from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Keep 008 anti-forge — do not drop / loosen RLS or trigger
-- -----------------------------------------------------------------------------
-- Expect still present after this script:
--   policy "rooms insert creator uid check"
--   trigger/function rooms_enforce_created_by_user_id (SECURITY INVOKER)
-- Clients no longer INSERT, but policies remain defense-in-depth if grants regress.
-- SELECT policy "rooms are readable by anon" from 001 unchanged (RLS USING true);
-- column GRANT is what hides host_token_hash.

-- Optional: ensure occupant_count default remains 1 for inserts that omit it.
alter table public.rooms
  alter column occupant_count set default 1;

commit;

-- =============================================================================
-- ROLLBACK A — data-preserving; DO NOT re-open hash disclosure or forge
-- FORBIDDEN:
--   • grant select on table public.rooms (table-wide) to anon/authenticated
--   • grant select (host_token_hash) to anon/authenticated/PUBLIC
--   • grant insert on table public.rooms to anon/authenticated
--   • grant insert (host_token_hash | occupant_count | created_by_user_id) to clients
--   • drop 008 trigger / loosen RLS WITH CHECK to true
-- Keeps: column SELECT omit hash, no client INSERT, 008 anti-forge, all row data.
-- App: keep service_role create (no privilege rollback needed for feature off).
-- =============================================================================
-- -- SQL: intentionally empty / no-op for privileges.
-- -- Confirm harden still present (read-only):
-- select grantee, column_name, privilege_type
-- from information_schema.column_privileges
-- where table_schema = 'public' and table_name = 'rooms'
--   and column_name = 'host_token_hash'
--   and grantee in ('anon', 'authenticated', 'PUBLIC');
-- -- Expect: zero rows (or no SELECT/INSERT/UPDATE).
--
-- select grantee, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public' and table_name = 'rooms'
--   and grantee in ('anon', 'authenticated')
--   and privilege_type = 'INSERT';
-- -- Expect: zero rows.

-- =============================================================================
-- ROLLBACK B — restore pre-009 client INSERT of public cols (NOT hash SELECT)
-- Still FORBIDDEN: host_token_hash SELECT; created_by_user_id INSERT; table-wide
-- INSERT that includes every column. Separate explicit approval only.
-- Use only if Preview must temporarily allow anon INSERT of non-sensitive cols
-- (weaker — re-opens PostgREST room spam without host token). Prefer app fix.
-- =============================================================================
-- begin;
-- revoke insert on table public.rooms from anon, authenticated;
-- grant insert (
--   id,
--   name,
--   topic,
--   category,
--   intro,
--   lat,
--   lng,
--   created_at,
--   created_by_nickname,
--   cover_url
-- ) on table public.rooms to anon, authenticated;
-- -- still omit: host_token_hash, occupant_count, created_by_user_id
-- -- SELECT harden from §1 stays (no hash SELECT restore).
-- commit;
