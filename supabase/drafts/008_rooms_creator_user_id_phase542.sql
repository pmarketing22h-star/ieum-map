-- =============================================================================
-- IEUM MAP — Phase 5.4.2 / 5.4.5.1 rooms.created_by_user_id (DRAFT + harden)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview only after explicit user approval. Never Production. $0.
--
-- Why: Creator display refreshes from profiles_public after MY ROOM edits.
-- Harden (5.4.5.1): block anon/authenticated from forging created_by_user_id.
--
-- Approach (defense in depth — why not RLS-only / trigger-only / GRANT-only):
--   1) Column GRANT: REVOKE table INSERT, re-GRANT INSERT without created_by_user_id.
--      Table-level INSERT would otherwise bypass column revoke — must revoke first.
--   2) Trigger: non–service_role inserts/updates force created_by_user_id = auth.uid()
--      (null for anon guests). service_role keeps API-set value (JWT verified in Next).
--   3) RLS INSERT WITH CHECK: uuid is null OR uuid = auth.uid() (service_role bypasses RLS).
--   4) Explicit REVOKE UPDATE — clients already lack UPDATE grant (003); keep it closed.
--
-- App create path: member UUID writes MUST use service_role (same trust model as delete).
-- Guest create: anon INSERT without the column → NULL. host_token_hash insert unchanged.
-- No nick→UUID backfill. No room/message deletes. No 006/007 / profiles_public changes.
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
-- 003 granted table-level INSERT (all columns). New columns inherit that.
-- Table GRANT INSERT supersedes column omit — revoke table INSERT first.
revoke insert on table public.rooms from anon, authenticated;
revoke update on table public.rooms from anon, authenticated;
revoke delete on table public.rooms from anon, authenticated;

-- Public create cols only — omit created_by_user_id (server/service_role only).
-- host_token_hash kept so existing anon create+hash path still works until optional harden.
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

-- SELECT stays table-level (list/get); created_by_user_id is readable for CreatorByline.
grant select on table public.rooms to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) RLS INSERT — clients may only leave UUID null or equal auth.uid()
-- -----------------------------------------------------------------------------
drop policy if exists "rooms are insertable by anon" on public.rooms;
drop policy if exists "rooms insert creator uid check" on public.rooms;

create policy "rooms insert creator uid check"
  on public.rooms for insert
  to anon, authenticated
  with check (
    created_by_user_id is null
    or created_by_user_id = auth.uid()
  );

-- SELECT policy unchanged (001). No UPDATE/DELETE policies for clients.

-- -----------------------------------------------------------------------------
-- 4) Trigger — overwrite forged UUID on client roles; allow service_role
-- -----------------------------------------------------------------------------
create or replace function public.rooms_enforce_created_by_user_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  -- Trusted Next.js path (SUPABASE_SERVICE_ROLE_KEY): keep verified UUID from API.
  if jwt_role = 'service_role' then
    return new;
  end if;

  -- anon / authenticated (and any other client role): never trust payload.
  -- Guests (auth.uid() null) → NULL. Logged-in direct insert → own uid only.
  new.created_by_user_id := auth.uid();
  return new;
end;
$$;

comment on function public.rooms_enforce_created_by_user_id() is
  'Phase 5.4.5.1: force created_by_user_id = auth.uid() for non–service_role; service_role preserves API value.';

drop trigger if exists rooms_enforce_created_by_user_id on public.rooms;
create trigger rooms_enforce_created_by_user_id
  before insert or update of created_by_user_id
  on public.rooms
  for each row
  execute function public.rooms_enforce_created_by_user_id();

commit;

-- =============================================================================
-- ROLLBACK A — disable harden / feature writes, PRESERVE UUID column + data
-- Does NOT drop created_by_user_id. Re-opens client insert including the column
-- (pre-harden forge surface returns). Prefer this if you only need to unwind policy.
-- Requires separate approval from Rollback B.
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
-- -- column + index + existing UUID values remain
-- commit;

-- =============================================================================
-- ROLLBACK B — drop index + column (UUID DATA LOSS). Separate explicit approval.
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
-- drop index if exists public.rooms_created_by_user_id_idx;
-- alter table public.rooms drop column if exists created_by_user_id;
-- commit;
