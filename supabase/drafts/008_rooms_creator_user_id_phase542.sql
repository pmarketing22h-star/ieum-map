-- =============================================================================
-- IEUM MAP — Phase 5.4.2 / 5.4.5.1 rooms.created_by_user_id (DRAFT + harden)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview) only after explicit approval. Never Production. $0.
--
-- Why: Creator display refreshes from profiles_public after MY ROOM edits.
-- Harden: block anon/authenticated forging created_by_user_id (INSERT/UPDATE).
--
-- APPROVED stack: column GRANT + Next JWT verify + service_role write.
-- Extra defense: RLS INSERT WITH CHECK + INVOKER trigger (no DEFINER).
--
-- Why INVOKER (not DEFINER):
--   Trigger only reads auth.uid()/auth.role() and assigns NEW — no cross-table
--   reads. DEFINER not required. search_path='' + schema-qualified auth.*.
--
-- Who may set created_by_user_id:
--   • service_role (Next /api/rooms after JWT verify) — INSERT trusted value
--   • postgres / supabase_admin (SQL Editor) — intentional admin writes allowed
--   • FK ON DELETE SET NULL — UPDATE to NULL always allowed (must not block)
--   • anon/authenticated — never; trigger forces auth.uid() (null for guests)
--
-- App create: member UUID → getSupabaseAdminClient() (service_role). Guest → anon.
-- No nick→UUID backfill. No room/message row deletes. No 006/007 / profiles_public changes.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Column + FK + index (additive; existing rows stay NULL)
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists created_by_user_id uuid
    references auth.users (id) on delete set null;

create index if not exists rooms_created_by_user_id_idx
  on public.rooms (created_by_user_id);

comment on column public.rooms.created_by_user_id is
  'Phase 5.4.2/5.4.5.1: Auth UUID of creator when known. Server (service_role) write only after JWT verify. Display via profiles_public; created_by_nickname is stamp/fallback.';

-- -----------------------------------------------------------------------------
-- 2) Privileges — clients cannot INSERT/UPDATE created_by_user_id
-- -----------------------------------------------------------------------------
-- Table-level INSERT includes every column and bypasses column omit — revoke first.
revoke all on table public.rooms from public;
revoke insert on table public.rooms from anon, authenticated;
revoke update on table public.rooms from anon, authenticated;
revoke delete on table public.rooms from anon, authenticated;

-- INSERT cols omit created_by_user_id (server/service_role only).
-- host_token_hash kept for current anon create+hash path (Phase 5.5: tighten).
grant insert (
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
  host_token_hash
) on table public.rooms to anon, authenticated;

-- SELECT table-level (CreatorByline needs created_by_user_id).
-- Phase 5.5 backlog: omit host_token_hash from SELECT column grants.
grant select on table public.rooms to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) RLS INSERT — clients: uuid null OR uuid = auth.uid()
-- -----------------------------------------------------------------------------
drop policy if exists "rooms are insertable by anon" on public.rooms;
drop policy if exists "rooms insert creator uid check" on public.rooms;

create policy "rooms insert creator uid check"
  on public.rooms for insert
  to anon, authenticated
  with check (
    created_by_user_id is null
    or created_by_user_id = (select auth.uid())
  );

-- SELECT policy from 001 unchanged. No client UPDATE/DELETE policies.

-- -----------------------------------------------------------------------------
-- 4) Trigger — SECURITY INVOKER (DEFINER not required)
-- -----------------------------------------------------------------------------
create or replace function public.rooms_enforce_created_by_user_id()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  jwt_role text := coalesce((select auth.role()), '');
  db_user text := current_user;
begin
  -- FK ON DELETE SET NULL (and intentional clears): never block nulling.
  if tg_op = 'UPDATE' and new.created_by_user_id is null then
    return new;
  end if;

  -- Trusted writers: Next service_role (JWT-verified create) or SQL admin roles.
  if jwt_role = 'service_role'
     or db_user in ('postgres', 'supabase_admin', 'supabase_auth_admin')
  then
    return new;
  end if;

  -- anon / authenticated (and other client roles): never trust payload.
  -- Guests → null. Direct authenticated insert → own uid only.
  new.created_by_user_id := (select auth.uid());
  return new;
end;
$$;

comment on function public.rooms_enforce_created_by_user_id() is
  'Phase 5.4.5.1 INVOKER: clients forced to auth.uid(); service_role/admin pass-through; UPDATE to NULL always allowed for FK ON DELETE SET NULL.';

revoke all on function public.rooms_enforce_created_by_user_id() from public;
revoke all on function public.rooms_enforce_created_by_user_id() from anon;
revoke all on function public.rooms_enforce_created_by_user_id() from authenticated;
-- Trigger invocation still works for table owners / roles that fire INSERT;
-- grant EXECUTE to roles that insert into rooms so INVOKER trigger can run.
grant execute on function public.rooms_enforce_created_by_user_id() to anon, authenticated;

drop trigger if exists rooms_enforce_created_by_user_id on public.rooms;
create trigger rooms_enforce_created_by_user_id
  before insert or update of created_by_user_id
  on public.rooms
  for each row
  execute function public.rooms_enforce_created_by_user_id();

commit;

-- =============================================================================
-- ROLLBACK A — feature OFF in app only; PRESERVE UUID data + KEEP anti-forge
-- FORBIDDEN: table-wide GRANT INSERT (that re-opens forge).
-- Keeps: column, index, column INSERT omit, trigger, RLS WITH CHECK.
-- App: set STAMP_ROOM_CREATOR_USER_ID = false (stop service_role UUID stamp).
-- =============================================================================
-- -- SQL: intentionally empty / no-op for privileges.
-- -- Confirm anti-forge still present:
-- select tgname from pg_trigger
--   where tgrelid = 'public.rooms'::regclass
--     and tgname = 'rooms_enforce_created_by_user_id';
-- select polname from pg_policy pol
--   join pg_class c on c.oid = pol.polrelid
--   where c.relname = 'rooms' and pol.polname = 'rooms insert creator uid check';
-- -- App-only (src/lib/rooms/supabase-repository.ts):
-- --   const STAMP_ROOM_CREATOR_USER_ID = false;

-- =============================================================================
-- ROLLBACK B — drop index + column (UUID DATA LOSS). Separate explicit approval.
-- Restores pre-008 insert policy/grants after column is gone.
-- =============================================================================
-- begin;
-- drop trigger if exists rooms_enforce_created_by_user_id on public.rooms;
-- drop function if exists public.rooms_enforce_created_by_user_id();
-- drop policy if exists "rooms insert creator uid check" on public.rooms;
-- create policy "rooms are insertable by anon"
--   on public.rooms for insert
--   to anon, authenticated
--   with check (true);
-- revoke insert on table public.rooms from anon, authenticated;
-- grant insert on table public.rooms to anon, authenticated;
-- grant select on table public.rooms to anon, authenticated;
-- drop index if exists public.rooms_created_by_user_id_idx;
-- alter table public.rooms drop column if exists created_by_user_id;
-- commit;
