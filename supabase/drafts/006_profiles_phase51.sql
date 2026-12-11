-- =============================================================================
-- IEUM MAP Phase 5.2 — profiles 006 (HARDENED · final tweaks)
-- STATUS: DRAFT ONLY — DO NOT EXECUTE until the user explicitly approves.
-- Preview project only · $0 · no rooms/messages/Presence DDL · no Production
-- Guide: store docs/ieum-map-phase52-sql-apply-guide.md
-- Security: store docs/ieum-map-phase52-sql-security.md
-- =============================================================================
-- Permission model (summary):
--   • Base `profiles`: authenticated SELECT own row; INSERT/UPDATE only
--     (nickname, avatar_id, avatar_json, bio). System cols protected by trigger
--     + column privileges (created_at / updated_at / onboarding_completed_at).
--   • Anon: NO direct table SELECT.
--   • View `profiles_public` (security_invoker=false, owner rights): public
--     display cols only — user_id, nickname, avatar_id, avatar_json, bio.
--     user_id needed for directory joins; avatar_id for guest Presence palette.
--   • onboarding_completed_at: frozen for clients in 5.2; 5.3 will use a
--     SECURITY DEFINER RPC/trigger path later — not this migration.
--   • No Google email / real-name columns. No service_role in the Next.js app.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.is_valid_pixel_avatar(j jsonb)
returns boolean
language sql
immutable
as $$
  select
    j is not null
    and jsonb_typeof(j) = 'object'
    and (j ? 'skin')
    and (j ? 'hairStyle')
    and (j ? 'hairColor')
    and (j ? 'outfit')
    and (j ? 'outfitColor')
    and (j ? 'accessory')
    and jsonb_typeof(j->'skin') = 'string'
    and jsonb_typeof(j->'hairStyle') = 'string'
    and jsonb_typeof(j->'hairColor') = 'string'
    and jsonb_typeof(j->'outfit') = 'string'
    and jsonb_typeof(j->'outfitColor') = 'string'
    and jsonb_typeof(j->'accessory') = 'string'
    and (j->>'skin') in ('fair', 'light', 'medium', 'tan', 'deep')
    and (j->>'hairStyle') in ('short', 'bob', 'long', 'spiky', 'bun', 'bald')
    and (j->>'hairColor') in ('black', 'brown', 'blonde', 'auburn', 'pink', 'mint')
    and (j->>'outfit') in ('tee', 'hoodie', 'overalls', 'dress')
    and (j->>'outfitColor') in ('cream', 'forest', 'coral', 'sky', 'ink', 'sun')
    and (j->>'accessory') in ('none', 'glasses', 'hat', 'scarf', 'flower')
    -- Reject extra keys beyond the 6 PixelAvatar fields
    and (
      select count(*) = 6
      from jsonb_object_keys(j) as keys(k)
    )
    and (
      select bool_and(
        keys.k in (
          'skin',
          'hairStyle',
          'hairColor',
          'outfit',
          'outfitColor',
          'accessory'
        )
      )
      from jsonb_object_keys(j) as keys(k)
    );
$$;

-- Single BEFORE trigger: trim nick, stamp times, freeze system columns from clients.
create or replace function public.profiles_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.nickname := trim(new.nickname);
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();
    -- 5.2: clients must not set completion; 5.3 SECURITY DEFINER RPC will own this.
    new.onboarding_completed_at := null;
    return new;
  elsif tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.nickname := trim(new.nickname);
    new.created_at := old.created_at;
    new.updated_at := now();
    new.onboarding_completed_at := old.onboarding_completed_at;
    return new;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Table (idempotent)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  avatar_id text not null default 'mint',
  avatar_json jsonb not null default '{
    "skin":"medium",
    "hairStyle":"short",
    "hairColor":"brown",
    "outfit":"tee",
    "outfitColor":"forest",
    "accessory":"none"
  }'::jsonb,
  bio text,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists avatar_json jsonb;

update public.profiles
set avatar_json = coalesce(
  avatar_json,
  '{
    "skin":"medium",
    "hairStyle":"short",
    "hairColor":"brown",
    "outfit":"tee",
    "outfitColor":"forest",
    "accessory":"none"
  }'::jsonb
)
where avatar_json is null;

alter table public.profiles
  alter column avatar_json set default '{
    "skin":"medium",
    "hairStyle":"short",
    "hairColor":"brown",
    "outfit":"tee",
    "outfitColor":"forest",
    "accessory":"none"
  }'::jsonb;

alter table public.profiles
  alter column avatar_json set not null;

-- Drop legacy checks so hardened ones re-apply idempotently
alter table public.profiles drop constraint if exists profiles_nickname_check;
alter table public.profiles drop constraint if exists profiles_nickname_format;
alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles drop constraint if exists profiles_avatar_json_valid;
alter table public.profiles drop constraint if exists profiles_avatar_json_check;

alter table public.profiles
  add constraint profiles_nickname_format
  check (
    nickname = trim(nickname)
    and char_length(nickname) between 2 and 16
    and nickname ~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_]+$'
  );

alter table public.profiles
  add constraint profiles_bio_check
  check (bio is null or char_length(bio) <= 160);

alter table public.profiles
  add constraint profiles_avatar_json_valid
  check (public.is_valid_pixel_avatar(avatar_json));

drop index if exists public.profiles_nickname_lower_uidx;
create unique index profiles_nickname_lower_uidx
  on public.profiles (lower(trim(nickname)));

-- Replace older split triggers with one before_write
drop trigger if exists profiles_set_updated_at on public.profiles;
drop trigger if exists profiles_normalize_nickname on public.profiles;
drop trigger if exists profiles_before_write on public.profiles;
create trigger profiles_before_write
  before insert or update on public.profiles
  for each row execute function public.profiles_before_write();

-- Drop obsolete helper functions if present (CHECK already dropped above)
drop function if exists public.profiles_set_updated_at();
drop function if exists public.profiles_normalize_nickname();

alter table public.profiles enable row level security;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles select own" on public.profiles;
drop policy if exists "profiles insert own" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;

create policy "profiles select own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = user_id);

create policy "profiles insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "profiles update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- Public projection view
-- security_invoker=false → runs as view owner (bypasses RLS) so anon can read
-- display fields WITHOUT a broad base-table SELECT (which would leak internals).
-- Public cols: user_id (join key for chat/MY/CLUB), nickname, avatar_id
-- (Presence palette compat), avatar_json, bio. No onboarding/timestamps.
-- -----------------------------------------------------------------------------
drop view if exists public.profiles_public;
create view public.profiles_public
with (security_invoker = false)
as
select
  user_id,
  nickname,
  avatar_id,
  avatar_json,
  bio
from public.profiles;

comment on view public.profiles_public is
  'Public member display only (security_invoker=false / owner). No onboarding_completed_at / timestamps.';

-- -----------------------------------------------------------------------------
-- Grants — column write control (user-editable only)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on table public.profiles from anon;
revoke all on table public.profiles from authenticated;

grant select on table public.profiles to authenticated;
grant insert (user_id, nickname, avatar_id, avatar_json, bio)
  on table public.profiles to authenticated;
grant update (nickname, avatar_id, avatar_json, bio)
  on table public.profiles to authenticated;
-- created_at / updated_at / onboarding_completed_at: no INSERT/UPDATE grant to clients

revoke all on public.profiles_public from anon;
revoke all on public.profiles_public from authenticated;
grant select on public.profiles_public to anon, authenticated;

commit;

-- =============================================================================
-- ROLLBACK A — data-preserving (keeps `profiles` rows / member data)
-- Removes harden objects that can be re-applied; does NOT drop the table.
-- Order: drop VIEW → drop CHECK (before function) → drop trigger → drop function
--         → restore simple own-row grants (optional safe defaults).
-- =============================================================================
-- begin;
-- drop view if exists public.profiles_public;
-- alter table public.profiles drop constraint if exists profiles_avatar_json_valid;
-- alter table public.profiles drop constraint if exists profiles_nickname_format;
-- alter table public.profiles drop constraint if exists profiles_bio_check;
-- drop trigger if exists profiles_before_write on public.profiles;
-- drop trigger if exists profiles_set_updated_at on public.profiles;
-- drop trigger if exists profiles_normalize_nickname on public.profiles;
-- drop function if exists public.profiles_before_write();
-- drop function if exists public.profiles_set_updated_at();
-- drop function if exists public.profiles_normalize_nickname();
-- drop function if exists public.is_valid_pixel_avatar(jsonb);
-- -- Keep unique index + table + rows. Re-grant broad update if you must roll
-- -- column privileges back (Preview recovery only):
-- grant select, insert, update on table public.profiles to authenticated;
-- commit;

-- =============================================================================
-- ROLLBACK B — install-cancel (DESTROYS profiles table + member profile rows)
-- Use only when cancelling a fresh install with no data you care about.
-- Does NOT touch rooms/messages/Presence/auth.users.
-- Order: view → CHECKs → triggers → functions → policies → index → table
-- =============================================================================
-- begin;
-- drop view if exists public.profiles_public;
-- alter table public.profiles drop constraint if exists profiles_avatar_json_valid;
-- alter table public.profiles drop constraint if exists profiles_nickname_format;
-- alter table public.profiles drop constraint if exists profiles_bio_check;
-- drop trigger if exists profiles_before_write on public.profiles;
-- drop trigger if exists profiles_set_updated_at on public.profiles;
-- drop trigger if exists profiles_normalize_nickname on public.profiles;
-- drop function if exists public.profiles_before_write();
-- drop function if exists public.profiles_set_updated_at();
-- drop function if exists public.profiles_normalize_nickname();
-- drop function if exists public.is_valid_pixel_avatar(jsonb);
-- drop policy if exists "profiles update own" on public.profiles;
-- drop policy if exists "profiles insert own" on public.profiles;
-- drop policy if exists "profiles select own" on public.profiles;
-- drop policy if exists "profiles read" on public.profiles;
-- drop index if exists public.profiles_nickname_lower_uidx;
-- drop table if exists public.profiles;
-- commit;
