-- =============================================================================
-- IEUM MAP — Phase 5.5.4 B3 — room_presence_sessions occupancy ledger
-- DRAFT 011 — DO NOT APPLY without explicit approval
-- Target: ieum-preview ONLY · NO Production · NO DELETE/TRUNCATE of user content
-- Keep drafts/migrations 006–010 · $0 · no ticket table · no move→DB
--
-- Continuity for T2 (HMAC tickets + thin presence_sessions):
--   • Tickets remain STATELESS (HMAC) — this table is NOT a ticket store
--   • Rows = verified occupancy / roster after server enter (B3-1+)
--   • Occupancy SoT (B3-4 target):
--       members → COUNT DISTINCT user_id (same UUID = 1 active in a room)
--       guests  → COUNT verified session_id rows (kind=guest)
--   • Heartbeat refreshes last_seen / expires_at (~20s client interval; ~60s soft TTL)
--   • Expired session cleanup: DELETE WHERE expires_at < now() (on-read and/or cron)
--   • RLS: no client INSERT/UPDATE/DELETE; service_role via Next API only
--
-- B3-0 ships this draft for design continuity ONLY — do not execute.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Table — thin verified presence ledger (not tickets)
-- -----------------------------------------------------------------------------
create table if not exists public.room_presence_sessions (
  room_id text not null,
  session_id text not null,
  kind text not null check (kind in ('guest', 'member')),
  user_id uuid null references auth.users (id) on delete cascade,
  guest_id text null,
  nickname text null,
  avatar_id text null,
  last_seen timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (room_id, session_id),
  constraint room_presence_sessions_subject_chk check (
    (kind = 'member' and user_id is not null and guest_id is null)
    or (kind = 'guest' and user_id is null and guest_id is not null)
  )
);

comment on table public.room_presence_sessions is
  'B3 verified occupancy/roster ledger. Not a join-ticket store. Server (service_role) only. DRAFT 011 — do not apply without approval.';

comment on column public.room_presence_sessions.user_id is
  'Attested Auth UUID from enter API (JWT) only. Same UUID counts as 1 active occupant per room.';

comment on column public.room_presence_sessions.guest_id is
  'Verified guest principal (typically session_id). Occupancy counts unique guest sessions.';

comment on column public.room_presence_sessions.expires_at is
  'Soft TTL (~60s) refreshed by heartbeat. Missed HB → row expires → occupancy drops.';

create index if not exists room_presence_sessions_room_expires_idx
  on public.room_presence_sessions (room_id, expires_at);

create index if not exists room_presence_sessions_user_live_idx
  on public.room_presence_sessions (room_id, user_id)
  where kind = 'member' and user_id is not null;

create index if not exists room_presence_sessions_expires_idx
  on public.room_presence_sessions (expires_at);

-- -----------------------------------------------------------------------------
-- 1) RLS — deny client mutate; no anon/authenticated writes
-- -----------------------------------------------------------------------------
alter table public.room_presence_sessions enable row level security;

revoke all on table public.room_presence_sessions from public;
revoke insert, update, delete, truncate, references, trigger
  on table public.room_presence_sessions from anon, authenticated;
revoke select on table public.room_presence_sessions from public, anon, authenticated;

-- service_role: Next enter/heartbeat/leave/roster APIs only.
revoke truncate, references, trigger
  on table public.room_presence_sessions from service_role;
grant select, insert, update, delete
  on table public.room_presence_sessions to service_role;

-- No permissive policies for anon/authenticated — empty policy set + RLS on
-- means client roles cannot read/write even if GRANTs leak later.
drop policy if exists room_presence_sessions_deny_all on public.room_presence_sessions;

-- Optional: explicit deny-all for documentation (Postgres RLS default deny when
-- no policy allows). Skip creating a always-false policy to avoid surprises.

-- -----------------------------------------------------------------------------
-- 2) Occupancy helper (security definer) — COUNT rule for map glow (B3-4)
--    members: distinct user_id; guests: each live guest row
-- -----------------------------------------------------------------------------
create or replace function public.room_verified_occupant_count(p_room_id text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select count(*)::integer from (
        select user_id as k
        from public.room_presence_sessions
        where room_id = p_room_id
          and kind = 'member'
          and user_id is not null
          and expires_at > now()
        group by user_id
        union all
        select session_id as k
        from public.room_presence_sessions
        where room_id = p_room_id
          and kind = 'guest'
          and expires_at > now()
      ) u
    ),
    0
  );
$$;

revoke all on function public.room_verified_occupant_count(text) from public;
-- Read-only count may be exposed later via API; default revoke until B3-4 decides.
revoke execute on function public.room_verified_occupant_count(text)
  from anon, authenticated;
grant execute on function public.room_verified_occupant_count(text) to service_role;

-- -----------------------------------------------------------------------------
-- 3) Expired cleanup helper (service_role / scheduled) — no user content DELETE
-- -----------------------------------------------------------------------------
create or replace function public.room_presence_sessions_cleanup_expired()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.room_presence_sessions
  where expires_at < now();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.room_presence_sessions_cleanup_expired() from public;
revoke execute on function public.room_presence_sessions_cleanup_expired()
  from anon, authenticated;
grant execute on function public.room_presence_sessions_cleanup_expired()
  to service_role;

commit;

-- =============================================================================
-- APPLY NOTES (when approved later — NOT now):
--   1) Run on ieum-preview only after B3-1+ enter path exists or with flag off
--   2) Verify: anon/authenticated cannot INSERT/UPDATE/DELETE/SELECT rows
--   3) Verify: service_role upsert + cleanup works from Next API
--   4) Never store ticket ciphertext here
--   5) Never write move x/y into this table
-- =============================================================================
