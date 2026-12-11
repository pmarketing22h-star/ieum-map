-- Isolated local Postgres stub for draft 016 verify. NOT for Preview/Production.
-- Creates minimal auth/roles/profiles/interest_tags (+ residual rooms/clubs/member_saves shells).

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

create schema if not exists auth;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create table if not exists public.profiles (
  user_id uuid primary key,
  nickname text not null,
  avatar_id text null,
  avatar_json jsonb null,
  bio text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  onboarding_completed_at timestamptz null
);

create table if not exists public.interest_tags (
  slug text primary key,
  label_ko text not null,
  sort_order int not null default 0,
  active boolean not null default true
);

insert into public.interest_tags (slug, label_ko, sort_order, active) values
  ('music', '음악', 50, true),
  ('festival', '페스티벌', 20, true),
  ('cafe', '카페', 10, true)
on conflict (slug) do nothing;

-- Residual shells (016 must not mutate grants on these)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'stub',
  host_token_hash text null
);
revoke all on table public.rooms from public, anon, authenticated;
grant select (id, title) on table public.rooms to anon, authenticated;
-- host_token_hash: no SELECT for anon/authenticated

create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'stub'
);
revoke all on table public.clubs from public, anon, authenticated;
grant select (id, name) on table public.clubs to anon, authenticated;

create table if not exists public.member_saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null default 'stub'
);
revoke all on table public.member_saves from public, anon, authenticated;
grant select, delete on table public.member_saves to authenticated;
-- no UPDATE grant (013 spirit)

grant usage on schema public to anon, authenticated, service_role;
