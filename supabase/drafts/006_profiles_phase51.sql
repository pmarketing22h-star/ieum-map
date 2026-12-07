-- =============================================================================
-- IEUM MAP Phase 5.2 — profiles 006 (HARDENED)
-- STATUS: DRAFT ONLY — DO NOT EXECUTE until the user explicitly approves.
-- Preview project only · $0 · no rooms/messages/Presence DDL · no Production
-- Guide: store docs/ieum-map-phase52-sql-apply-guide.md
-- Security notes: store docs/ieum-map-phase52-sql-security.md
-- =============================================================================
-- Permission model (summary):
--   • Base table `profiles`: authenticated SELECT/UPDATE/UPDATE **own row only**.
--     Anon has NO direct table SELECT (blocks onboarding_completed_at / timestamps leak).
--   • View `profiles_public`: user_id, nickname, avatar_id, avatar_json, bio only.
--     SELECT for anon + authenticated (directory for chat/MY/CLUB later).
--   • No Google email / real-name columns. No service_role in the Next.js app.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Helpers: avatar_json enum validation (matches src/lib/avatar/types.ts)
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
    and (j->>'accessory') in ('none', 'glasses', 'hat', 'scarf', 'flower');
$$;

create or replace function public.profiles_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Trim nickname on write; reject empty-after-trim via check on table.
create or replace function public.profiles_normalize_nickname()
returns trigger
language plpgsql
as $$
begin
  new.nickname := trim(new.nickname);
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

-- Additive column if an older draft lacked avatar_json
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

-- Drop legacy/broad checks so we can re-apply hardened ones idempotently
alter table public.profiles drop constraint if exists profiles_nickname_check;
alter table public.profiles drop constraint if exists profiles_nickname_format;
alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles drop constraint if exists profiles_avatar_json_valid;
alter table public.profiles drop constraint if exists profiles_avatar_json_check;

-- Nickname: trimmed, 2–16, Hangul/Latin/digit/underscore (matches frontend)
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

-- Unique among members on normalized form (empty blocked by check)
drop index if exists public.profiles_nickname_lower_uidx;
create unique index profiles_nickname_lower_uidx
  on public.profiles (lower(trim(nickname)));

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.profiles_set_updated_at();

drop trigger if exists profiles_normalize_nickname on public.profiles;
create trigger profiles_normalize_nickname
  before insert or update of nickname on public.profiles
  for each row execute function public.profiles_normalize_nickname();

alter table public.profiles enable row level security;

-- -----------------------------------------------------------------------------
-- RLS — remove broad public SELECT on base table
-- -----------------------------------------------------------------------------
drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles select own" on public.profiles;
drop policy if exists "profiles insert own" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;

-- Own row: full member fields (incl. onboarding_completed_at, timestamps)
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

-- No DELETE policy (clients cannot wipe rows).

-- -----------------------------------------------------------------------------
-- Public projection view (no internal/onboarding columns)
-- security_invoker=false → owner rights so anon can read display fields without
-- needing a broad base-table SELECT policy (which would leak internal cols).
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
  'Public member display only. No onboarding_completed_at / timestamps. For chat/MY/CLUB.';

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on table public.profiles from anon;
revoke all on table public.profiles from authenticated;
grant select, insert, update on table public.profiles to authenticated;

revoke all on public.profiles_public from anon;
revoke all on public.profiles_public from authenticated;
grant select on public.profiles_public to anon, authenticated;

commit;

-- =============================================================================
-- ROLLBACK (run separately if you need to undo — lossless for rooms/messages)
-- Does NOT delete auth.users. Profiles rows are removed with the table.
-- =============================================================================
-- begin;
-- drop view if exists public.profiles_public;
-- drop trigger if exists profiles_normalize_nickname on public.profiles;
-- drop trigger if exists profiles_set_updated_at on public.profiles;
-- drop function if exists public.profiles_normalize_nickname();
-- drop function if exists public.profiles_set_updated_at();
-- drop function if exists public.is_valid_pixel_avatar(jsonb);
-- drop policy if exists "profiles update own" on public.profiles;
-- drop policy if exists "profiles insert own" on public.profiles;
-- drop policy if exists "profiles select own" on public.profiles;
-- drop index if exists public.profiles_nickname_lower_uidx;
-- drop table if exists public.profiles;
-- commit;
