-- =============================================================================
-- IEUM MAP Phase 5.2 — profiles (amended from Phase 5.1 draft 006)
-- STATUS: DRAFT ONLY — DO NOT EXECUTE until the user explicitly approves.
-- Tracker: Phase 5.2 Member Profile & Pixel Avatar
-- Guide (full paste + soft-complete note):
--   store docs/ieum-map-phase52-sql-apply-guide.md
-- =============================================================================
-- Review notes:
--   • Single `public.profiles` table — no duplicate profile tables.
--   • Adds `avatar_json` (pixel layers) beside legacy `avatar_id` (guest palette).
--   • No email / Google real-name columns. Public surface = nickname, avatar*, bio.
--   • Interest tags / profile_interests stay in Phase 5.0 Draft A — NOT in this file
--     (Phase 5.3). Do not mark onboarding_completed from the 5.2 app.
--   • Applying this SQL does NOT by itself fix Google→/onboarding auto-navigate.
--     That is gated by localStorage soft-complete (see apply guide §0).
-- Apply order (after approval, Preview project only):
--   1) Confirm Google Auth already working on Preview
--   2) Run THIS file in SQL editor (Preview)
--   3) Verify RLS in Authentication → Policies
--   4) Smoke: Google login → /onboarding nickname+avatar → map; guest `/` still works
-- Rollback: see bottom of file.
-- Impact: creates profiles (+ index/policies/grants). No rooms/messages/Presence DDL.
-- Cost: $0 (Supabase free SQL editor).
-- =============================================================================

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null
    check (char_length(trim(nickname)) between 2 and 16),
  -- Guest Presence palette key (mint/wave/…) — derived from avatar_json outfitColor
  avatar_id text not null default 'mint',
  -- Original free pixel avatar layers (skin/hair/outfit/accessory)
  avatar_json jsonb not null default '{
    "skin":"medium",
    "hairStyle":"short",
    "hairColor":"brown",
    "outfit":"tee",
    "outfitColor":"forest",
    "accessory":"none"
  }'::jsonb,
  bio text check (bio is null or char_length(bio) <= 160),
  -- Set only when Phase 5.3 interests finish — leave NULL after 5.2 wizard
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
  -- email / phone / real_name intentionally omitted (Auth only)
);

-- If an older 5.1 draft already created profiles without avatar_json:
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

-- Unique nicknames among members only (case-insensitive). Guests are localStorage.
create unique index if not exists profiles_nickname_lower_uidx
  on public.profiles (lower(nickname));

create or replace function public.profiles_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.profiles_set_updated_at();

alter table public.profiles enable row level security;

-- Public read of member display fields only (table has no email columns).
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- No DELETE policy for members (prevent accidental wipe via client).
-- No service_role usage from the Next.js app.

grant usage on schema public to anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;

-- =============================================================================
-- ROLLBACK (manual — only if you need to undo; also DRAFT)
-- =============================================================================
-- drop trigger if exists profiles_set_updated_at on public.profiles;
-- drop function if exists public.profiles_set_updated_at();
-- drop policy if exists "profiles update own" on public.profiles;
-- drop policy if exists "profiles insert own" on public.profiles;
-- drop policy if exists "profiles read" on public.profiles;
-- drop index if exists public.profiles_nickname_lower_uidx;
-- drop table if exists public.profiles;
