-- =============================================================================
-- IEUM MAP Phase 5.1 — profiles draft
-- STATUS: DRAFT ONLY — DO NOT EXECUTE until the user explicitly approves.
-- Tracker: IE-22 / Phase 5.1
-- =============================================================================
-- Apply order (after approval):
--   1) Confirm Auth Email provider enabled in Dashboard
--   2) Run THIS file in SQL editor (Preview project)
--   3) Verify RLS policies in Authentication → Policies
-- Rollback: see bottom of file.
-- =============================================================================

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(trim(nickname)) between 1 and 16),
  avatar_id text not null default 'mint',
  bio text check (bio is null or char_length(bio) <= 160),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
  -- email / phone intentionally omitted (Auth only)
);

-- Unique nicknames among members (case-insensitive)
create unique index if not exists profiles_nickname_lower_uidx
  on public.profiles (lower(nickname));

alter table public.profiles enable row level security;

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

grant usage on schema public to anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;

-- =============================================================================
-- ROLLBACK (only if you need to undo — also DRAFT, run manually)
-- =============================================================================
-- drop policy if exists "profiles update own" on public.profiles;
-- drop policy if exists "profiles insert own" on public.profiles;
-- drop policy if exists "profiles read" on public.profiles;
-- drop index if exists public.profiles_nickname_lower_uidx;
-- drop table if exists public.profiles;
